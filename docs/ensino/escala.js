function initServiceCalendar() {
  const select = document.querySelector('#serviceMonth');
  const title = document.querySelector('#serviceTitle');
  const period = document.querySelector('#servicePeriod');
  const source = document.querySelector('#serviceSource');
  const calendar = document.querySelector('#serviceCalendar');
  const months = Object.keys(serviceSchedules).sort().reverse();
  const monthFormat = new Intl.DateTimeFormat('pt-BR', { month: 'long' });
  const serviceDateFormat = new Intl.DateTimeFormat('sv-SE', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'America/Sao_Paulo',
  });
  let renderedDate;

  function monthStart(key) {
    const [year, month] = key.split('-').map(Number);
    return new Date(year, month - 1, 1);
  }

  function renderMonth() {
    renderedDate = serviceDateFormat.format(new Date());
    const date = monthStart(select.value);
    const month = monthFormat.format(date);
    const label = select.selectedOptions[0].text;
    const { version, source: sourceUrl, days } = serviceSchedules[select.value];
    title.textContent = `Escala de serviço · ${label}`;
    period.textContent = `Oficial de dia do CEBM · período de 1 a ${days.length} de ${month} · ${version}`;
    source.href = sourceUrl;

    calendar.innerHTML = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
      .map(day => `<div class="month-weekday">${day}</div>`).join('')
      + '<div class="month-day outside" aria-hidden="true"></div>'.repeat(date.getDay());

    days.forEach((shifts, index) => {
      const day = document.createElement('article');
      day.className = 'month-day';
      const dayKey = `${select.value}-${String(index + 1).padStart(2, '0')}`;
      const isToday = dayKey === renderedDate;
      day.innerHTML = `<div class="month-day-number">${index + 1}${isToday ? '<span class="month-today-label">Hoje</span>' : ''}</div>`;
      if (isToday) {
        day.classList.add('today');
        day.setAttribute('aria-current', 'date');
      }
      for (const [hours, duty, name] of shifts) {
        const shift = document.createElement('div');
        shift.className = duty === 'Sobreaviso' ? 'duty-chip standby' : 'duty-chip';
        shift.textContent = `${hours} · ${duty}`;
        if (name) {
          const officer = document.createElement('b');
          officer.textContent = name;
          shift.append(document.createElement('br'), officer);
        }
        day.append(shift);
      }
      calendar.append(day);
    });
  }

  for (const key of months) {
    const date = monthStart(key);
    const month = monthFormat.format(date);
    select.add(new Option(`${month[0].toUpperCase()}${month.slice(1)} ${date.getFullYear()}`, key));
  }
  const currentMonth = serviceDateFormat.format(new Date()).slice(0, 7);
  select.value = months.includes(currentMonth) ? currentMonth : months[0];
  select.addEventListener('change', renderMonth);
  renderMonth();
  setInterval(() => {
    if (serviceDateFormat.format(new Date()) !== renderedDate) renderMonth();
  }, 60_000);
}
