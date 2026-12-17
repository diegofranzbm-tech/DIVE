"""Atualiza os calendários públicos usados na seção Cursos."""
import json
import os
import re
import warnings
from datetime import date, datetime, timedelta, timezone
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from time import sleep
from urllib.error import URLError
from urllib.request import urlopen
from xml.etree import ElementTree
from zipfile import ZipFile

from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parents[2] / "docs" / "ensino"
PREFIX = "const funcionalCoursesData = "
TURNS = ("M1", "M2", "V1", "V2", "N1")
NON_LESSONS = {"feriado", "formatura", "férias", "recesso", "-"}


def calendar_layout(course_id, semester):
    if course_id == "cfs26":
        return [(col, 2) for col in (3, 5, 8, 11, 14, 17, 19)]
    if course_id == "cfp26":
        return [(col, 4) for col in range(5, 30, 4)]
    if (course_id == "cfo25" and semester >= 3) or (course_id == "cfo26" and semester == 4):
        return [(5, 1), (6, 2), (8, 2), (10, 2), (12, 2), (14, 2), (16, 1)]
    return [(col, 1) for col in range(5, 12)]


def normalized_cfo_dates(export, sheet_position):
    # Alguns cabeçalhos registram 20027. Subtrair 18.000 anos (45 ciclos
    # gregorianos) preserva o dia e o mês e permite ler o serial do Excel.
    with ZipFile(BytesIO(export)) as archive:
        root = ElementTree.fromstring(archive.read(f"xl/worksheets/sheet{sheet_position}.xml"))
    dates = {}
    for cell in root.findall(".//{*}c"):
        value = cell.findtext("{*}v")
        if value is not None and cell.get("t", "n") == "n":
            serial = float(value)
            if 6600000 < serial < 6650000:
                dates[cell.attrib["r"]] = date(1899, 12, 30) + timedelta(days=int(serial) - 6574365)
    return dates


def extract_sheet(course_id, semester, sheet, previous, corrected_dates):
    layout = calendar_layout(course_id, semester)
    last_col = max(col + width - 1 for col, width in layout)
    merged = {}
    for area in sheet.merged_cells.ranges:
        if area.min_col > last_col:
            continue
        value = sheet.cell(area.min_row, area.min_col).value
        for row in range(area.min_row, area.max_row + 1):
            for col in range(area.min_col, min(area.max_col, last_col) + 1):
                merged[row, col] = value

    cfs = course_id == "cfs26"
    records = []
    for row in range(1, sheet.max_row + 1):
        marker = str(sheet.cell(row, 1).value).strip()
        if cfs:
            if marker != "Semana":
                continue
            heading = row + 1
        else:
            if not re.fullmatch(r"\d+\s*[-–.]?\s*DATA", marker, re.I):
                continue
            heading = row
        if not any(sheet.cell(index, 2 if cfs else 4).value in TURNS
                   for index in range(heading + 2, heading + 7)):
            continue

        dates = {}
        for first, _ in layout:
            cell = sheet.cell(heading, first)
            if isinstance(cell.value, datetime):
                dates[first] = cell.value.date()
            elif cell.coordinate in corrected_dates:
                dates[first] = corrected_dates[cell.coordinate]
        if not dates:
            continue  # algumas abas repetem o rótulo DATA em linhas auxiliares

        for first, width in layout:
            day = dates.get(first)
            for index in range(heading + 2, heading + 7):
                turn = sheet.cell(index, 2 if cfs else 4).value
                if turn not in TURNS:
                    continue
                for offset in range(width):
                    col = first + offset
                    cell = sheet.cell(index, col)
                    source_cell = f"{index}:{col}"
                    value = merged.get((index, col), cell.value)
                    if not isinstance(value, str):
                        continue
                    subject = value.strip()
                    if not subject or subject.casefold() in NON_LESSONS or re.fullmatch(
                        r"\d\d:\d\d\s*-\s*\d\d:\d\d", subject
                    ):
                        continue
                    label = str(sheet.cell(heading + 1, col).value or "").strip()
                    if cell.value is None and not label and source_cell not in previous:
                        continue
                    if day is None or cell.data_type == "e":
                        raise ValueError(f"{sheet.title}!{cell.coordinate}: encontro com data ou disciplina inválida")
                    if cfs or course_id == "cfp26":
                        class_name = f"{(1 if cfs else 4) + offset}º Pel"
                    else:
                        class_name = label if label in ("T1", "T2") else f"T{1 + offset}"
                    record = dict(date=day.isoformat(), disc=subject, turn=turn, className=class_name,
                                  sourceSheet=sheet.title, sourceCell=source_cell)
                    if course_id.startswith("cfo"):
                        record["semester"] = semester
                    records.append(record)
    if not records or len({item["sourceCell"] for item in records}) != len(records):
        raise ValueError(f"{sheet.title}: calendário vazio ou com células duplicadas")
    return records


def read_calendar(course_id, course):
    spreadsheet_id = course["url"].split("/")[5]
    if not re.fullmatch(r"[A-Za-z0-9_-]+", spreadsheet_id):
        raise ValueError("ID de planilha inválido")
    url = f"https://docs.google.com/spreadsheets/d/{spreadsheet_id}/export?format=xlsx"
    for attempt in range(3):
        try:
            with urlopen(url, timeout=30) as response:
                export = response.read()
            break
        except (URLError, TimeoutError):
            if attempt == 2:
                raise
            sleep(2 ** (attempt + 1))
    with warnings.catch_warnings():
        warnings.filterwarnings("ignore", message="Cell .* is marked as a date but the serial value.*")
        workbook = load_workbook(BytesIO(export), data_only=True)
    records = []
    for semester, sheet_name in enumerate(course["sheets"], 1):
        corrected_dates = {}
        if course_id == "cfo26" and semester <= 2:
            corrected_dates = normalized_cfo_dates(export, workbook.sheetnames.index(sheet_name) + 1)
        previous = {item["sourceCell"] for item in course["schedule"] if item["sourceSheet"] == sheet_name}
        records.extend(extract_sheet(course_id, semester, workbook[sheet_name], previous, corrected_dates))
    return sorted(records, key=lambda item: (item["date"], TURNS.index(item["turn"]), item["className"]))


def main():
    data_path = ROOT / "cursos-funcional-data.js"
    summary_path = ROOT / "cursos-atualizacao-resumo.json"
    courses = json.loads(data_path.read_text(encoding="utf-8").removeprefix(PREFIX).strip().removesuffix(";"))
    summary = json.loads(summary_path.read_text(encoding="utf-8"))
    checked = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    succeeded = 0
    for course_id, course in courses.items():
        try:
            schedule = read_calendar(course_id, course)
        except Exception as error:
            print(f"::warning::{course_id}: {error}. Mantido o calendário anterior.")
            continue
        old = {(item["sourceSheet"], item["sourceCell"]): item for item in course["schedule"]}
        new = {(item["sourceSheet"], item["sourceCell"]): item for item in schedule}
        changed = sum(old[key] != new[key] for key in old.keys() & new.keys())
        print(f"{course_id}: {len(schedule)} encontros conferidos, "
              f"{len(new.keys() - old.keys())} novos, "
              f"{len(old.keys() - new.keys())} retirados, {changed} alterados")
        course.update(schedule=schedule, checked_at=checked, status="ok")
        summary[course_id].update(
            lessons=len(schedule), classes=sorted({item["className"] for item in schedule}),
            first=schedule[0]["date"], last=schedule[-1]["date"],
        )
        succeeded += 1
    if not succeeded:
        raise SystemExit("Nenhuma planilha pôde ser atualizada.")
    data = PREFIX + json.dumps(courses, ensure_ascii=False, separators=(",", ":")) + ";\n"
    version = sha256(data.encode("utf-8")).hexdigest()[:12]
    index_path = ROOT / "index.html"
    index, replaced = re.subn(r'(src="\./cursos-funcional-data\.js)(?:\?[^"]*)?"',
                              lambda match: f'{match[1]}?v={version}"',
                              index_path.read_text(encoding="utf-8"))
    if replaced != 1:
        raise SystemExit("Referência ao arquivo de calendários ausente ou duplicada.")
    data_path.write_text(data, encoding="utf-8")
    summary_path.write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    index_path.write_text(index, encoding="utf-8")
    if output := os.environ.get("GITHUB_OUTPUT"):
        with open(output, "a", encoding="utf-8") as stream:
            print(f"incomplete={str(succeeded != len(courses)).lower()}", file=stream)



if __name__ == "__main__":
    main()
