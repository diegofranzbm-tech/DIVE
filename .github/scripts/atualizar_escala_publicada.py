"""Atualiza a base de designações publicadas usada pelo gerador de escala."""
import calendar
import json
import re
from datetime import datetime
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from urllib.request import urlopen

from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parents[2] / "docs" / "ensino"
PREFIX = "const serviceGeneratorPublished = "
REFERENCE = re.compile(
    r'"(\d{4}-\d{2})":\s*\{\s*version:\s*"[^"]+",\s*'
    r'source:\s*"(https://drive\.google\.com/file/d/([\w-]+)/view)"'
)
SHIFTS = {
    "7h às 19h": "Presencial",
    "19h às 7h": "Sobreaviso",
    "7h às 7h": "Sobreaviso",
}


def read_schedule(month, file_id):
    with urlopen(f"https://drive.google.com/uc?export=download&id={file_id}", timeout=30) as response:
        export = response.read()
    workbook = load_workbook(BytesIO(export), data_only=True, read_only=True)
    days = {}
    day = None
    try:
        for raw_date, _, hours, duty, name in workbook["Escala"].iter_rows(max_col=5, values_only=True):
            if isinstance(raw_date, datetime):
                day = raw_date.day if raw_date.strftime("%Y-%m") == month else None
                if day is not None:
                    if day in days:
                        raise ValueError(f"Dia {day} aparece mais de uma vez")
                    days[day] = []
            if day is None or hours not in SHIFTS:
                continue
            if str(duty).strip().casefold() != SHIFTS[hours].casefold():
                raise ValueError(f"Tipo de serviço inesperado no dia {day}")
            days[day].append([hours, SHIFTS[hours], " ".join(str(name or "").split())])
    finally:
        workbook.close()
    year, number = map(int, month.split("-"))
    expected = range(1, calendar.monthrange(year, number)[1] + 1)
    if set(expected) != days.keys():
        raise ValueError("Datas incompletas na aba Escala")
    for day, shifts in days.items():
        if [item[0] for item in shifts] not in (["7h às 7h"], ["7h às 19h", "19h às 7h"]):
            raise ValueError(f"Turnos incompletos ou inesperados no dia {day}")
    return [days[day] for day in expected]


def main():
    data_path = ROOT / "gerador-escala-publicada.js"
    previous = {}
    if data_path.exists():
        previous = json.loads(data_path.read_text(encoding="utf-8").removeprefix(PREFIX).strip().removesuffix(";"))
    references = REFERENCE.findall((ROOT / "escala-data.js").read_text(encoding="utf-8"))
    if not references:
        raise SystemExit("Nenhuma planilha de escala vinculada.")
    published = {}
    for month, url, file_id in references:
        try:
            days = read_schedule(month, file_id)
        except Exception as error:
            print(f"::warning::Escala {month}: {error}")
            if previous.get(month, {}).get("source") == url:
                published[month] = previous[month]
            continue
        published[month] = {"source": url, "days": days}
        print(f"Escala {month}: {len(days)} datas conferidas no arquivo publicado")
    if not published:
        raise SystemExit("Nenhuma escala publicada disponível para os contadores.")
    content = PREFIX + json.dumps(published, ensure_ascii=False, separators=(",", ":")) + ";\n"
    version = sha256(content.encode("utf-8")).hexdigest()[:12]
    index_path = ROOT / "index.html"
    html, replaced = re.subn(r'(src="\./gerador-escala-publicada\.js)(?:\?[^"]*)?"',
                             lambda match: f'{match[1]}?v={version}"',
                             index_path.read_text(encoding="utf-8"))
    if replaced != 1:
        raise SystemExit("Referência à escala publicada ausente ou duplicada.")
    data_path.write_text(content, encoding="utf-8")
    index_path.write_text(html, encoding="utf-8")


if __name__ == "__main__":
    main()
