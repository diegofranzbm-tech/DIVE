'use strict';

const $ = id => document.getElementById(id);
const letters = 'ABCDE';
const range = n => Array.from({length:n}, (_,i) => i);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
})[c]);
const views = {
  tutorial:['Tutorial','Aprenda a preparar a prova, gerar as folhas de respostas e corrigir a turma.'],
  folhas:['Folhas de respostas','Configure o cartão-resposta, veja a prévia e baixe o PDF em A4.'],
  gabarito:['Gerador de gabarito','Selecione a resposta correta de cada questão e baixe o gabarito.'],
  formatador:['Formatador de prova','Envie um TXT ou Word para baixar a prova em PDF e o gabarito correspondente no mesmo ZIP.'],
  corretor:['Corretor em lote','Corrija cartões do Folha certa - CEBM a partir de um PDF ou de imagens digitalizadas.']
};
const scripts = new Map();
function library(file) {
  if (!scripts.has(file)) {
    scripts.set(file, new Promise((resolve,reject) => {
      const script = document.createElement('script');
      script.src = file;
      script.onload = resolve;
      script.onerror = () => {
        scripts.delete(file);
        reject(new Error('Falha ao carregar a biblioteca do arquivo.'));
      };
      document.head.append(script);
    }));
  }
  return scripts.get(file);
}

function save(name, content, type='text/plain;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([content], {type}));
  const a = Object.assign(document.createElement('a'), {href:url,download:name});
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function print(html) {
  $('print').innerHTML = html;
  window.print();
}

function options(n, selected) {
  return range(n).map(i => '<option '+(i+1===selected?'selected':'')+'>'+(i+1)+'</option>').join('');
}
function dimensions(n=20) {
  return '<label>Questões<select id="count">'+options(100,n)+'</select></label>'+
    '<label>Alternativas<select id="alternatives"><option>3</option><option>4</option><option selected>5</option></select></label>';
}
function config() {
  return {
    n:Number($('count').value), a:Number($('alternatives').value),
    half:$('half')?.checked && Number($('count').value)<=30,
    labels:range(4).map(i => $('label'+i)?.value.trim() || ''),
    id:$('identification')?.value || 'text', logo:currentLogo || defaultLogo
  };
}

const defaultLogo='cebm.webp';
let currentLogo='';
const halfHeight=148.5;
const halfMarks=[[9,9],[201,9],[9,139.5],[201,139.5]];
const numericID = id => /^[2-6]$/.test(id);
const idBubble = (col,digit) => [143+col*7,27+digit*4.2];
function idValue(id, mode) {
  return numericID(mode)||mode==='7' ? id.padStart(Number(mode),'0') : id;
}
function idPanel(c,p,top) {
  if(numericID(c.id)) {
    const digits=Number(c.id);
    const id=p.id?idValue(p.id,c.id):'';
    const out=['<rect x="132" y="'+(top+20)+'" width="54" height="49" fill="none" stroke="#000" stroke-width=".25"/>'];
    out.push('<rect x="'+(143+(digits-2)*7-1.2)+'" y="'+(top+17.1)+'" width="2.4" height="2.4"/>');
    range(10).forEach(d=>{
      out.push(svgText(136,top+28+d*4.2,d,2.7));
      range(digits).forEach(col=>{
        const [x,y]=idBubble(col,d);
        out.push('<circle cx="'+x+'" cy="'+(top+y)+'" r="1.55" stroke="#000" stroke-width=".28" fill="'+(id[col]===String(d)?'black':'none')+'"/>');
      });
    });
    return out.join('');
  }
  return p.id ? qrPanel(encodeURIComponent(idValue(p.id,c.id)),138,top+20,46) : '';
}
function qrPanel(value,left,top,width) {
  if(!window.qrcode) return '';
  const qr=qrcode(0,'M');
  qr.addData(value);
  qr.make();
  const n=qr.getModuleCount(), scale=width/(n+8);
  const modules=[];
  for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
    if(qr.isDark(y,x)) modules.push('M'+x+' '+y+'h1v1h-1z');
  }
  return '<path fill="#000" shape-rendering="crispEdges" transform="translate('+(left+4*scale)+' '+(top+4*scale)+') scale('+scale+')" d="'+modules.join('')+'"/>';
}

const fiducials = [[9,9],[201,9],[9,288],[201,288]];
function locations(n,a,half,slot=0) {
  const columns = half ? 3 : n>50 ? 4 : n>25 ? 3 : 2;
  const rows = Math.ceil(n/columns);
  const height = half ? halfHeight : 297;
  return range(n).map(q => {
    const x = 14 + Math.floor(q/rows)*(182/columns);
    const y = slot*148.5 + (half ? 77 : 108) + q%rows*Math.min(7,(height-(half?89:120))/rows);
    return {x,y, bubbles:range(a).map(i => [x+11+i*6.5,y])};
  });
}
function svgText(x,y,value,size=3.3,extra='') {
  return '<text x="'+x+'" y="'+y+'" font-size="'+size+'" '+extra+'>'+esc(value)+'</text>';
}
function framedLocations(n,a) {
  const columns=n>50?4:n>25?3:2;
  const rows=Math.ceil(n/columns);
  const band=6.05;
  const columnWidth=12+a*6;
  return range(n).map(q=>{
    const x=105-columns*columnWidth/2+Math.floor(q/rows)*columnWidth;
    const y=181+(q%rows-(rows-1)/2)*band;
    return {x,y,bubbles:range(a).map(i=>[x+10+i*6,y])};
  });
}

function framedSheet(c,p) {
  const out=[];
  const border=(x,y,w,h,weight=.3)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="none" stroke="#000" stroke-width="'+weight+'"/>';
  function field(x,y,w,h,label,value='',align='start') {
    out.push(border(x,y,w,h));
    const tx=align==='end'?x+w-3:x+3;
    out.push(svgText(tx,y+.9,label,2.2,'text-anchor="'+align+'" stroke="white" stroke-width="1.6" paint-order="stroke"'));
    out.push(svgText(tx,y+5.5,value,3,'text-anchor="'+align+'" '+(value.length>w/1.6?'textLength="'+(w-6)+'" lengthAdjust="spacingAndGlyphs"':'')));
  }
  if(c.logo) out.push('<image x="17.5" y="19.3" width="16" height="16" href="'+esc(c.logo)+'"/>');
  const labels=[c.labels[0]||'Folha de respostas',...c.labels.slice(1).filter(Boolean)];
  labels.forEach((label,i)=>out.push(svgText(17.5,40+i*5.1,label,i?3.5:4.4,
    (i?'':'font-weight="700" ')+(label.length>(i?48:35)?'textLength="105" lengthAdjust="spacingAndGlyphs"':''))));
  const instructions=[
    ['Use caneta preta ou azul-escura.'],
    ['Pinte cada bolha por inteiro.'],
    ['Marque uma alternativa por questão.'],
    ['Mantenha a folha lisa e sem dobras.'],
    ['Inicie a prova somente quando autorizado.'],
    ['Não é permitido qualquer tipo de consulta a materiais de',
      'estudo ou a outros alunos.'],
    ['Os alunos deverão manter seus aparelhos eletrônicos (celulares,',
      'smartphones, tablets e similares) desligados durante a prova.'],
    ['Para cada questão objetiva, há apenas uma resposta correta,',
      'que deverá ser marcada com caneta azul ou preta, sem rasuras',
      'no GABARITO da prova.']
  ];
  out.push(svgText(17.5,59,'Instruções',3.1,'font-weight="700"'));
  let instructionY=63;
  instructions.forEach((lines,i)=>{
    out.push(svgText(17.5,instructionY,(i+1)+'.',2.65));
    lines.forEach(line=>{
      const markup=esc(line).replace('GABARITO','<tspan font-weight="700">GABARITO</tspan>');
      out.push('<text x="21" y="'+instructionY+'" font-size="2.65">'+markup+'</text>');
      instructionY+=2.85;
    });
  });
  out.push(svgText(17.5,98,'Preenchimento correto:',3.05));
  out.push('<circle cx="58.5" cy="97" r="1.7"/>');
  out.push(svgText(63.5,98,'Incorretos:',3.05));
  out.push('<g transform="translate(0 3.5)" fill="none" stroke="#000" stroke-width=".4"><circle cx="85" cy="93.5" r="1.7"/><path d="m83.8 92.3 2.4 2.4m0-2.4-2.4 2.4"/><circle cx="92" cy="93.5" r="1.7"/><path d="m90.9 93.5.7.7 1.4-1.6"/></g>');
  if(c.id!=='none') {
    field(126.5,19.3,66.5,8.8,'ID acadêmico',p.id?idValue(p.id,c.id):'','end');
    out.push(border(126.5,31.5,66.5,65.5,.9));
    out.push('<g transform="translate(0 21)">'+idPanel(c,p,0)+'</g>');
  }

  out.push(border(17.5,100.5,176,157,.9));
  const rows=Math.ceil(c.n/(c.n>50?4:c.n>25?3:2));
  framedLocations(c.n,c.a).forEach(({x,y,bubbles},i)=>{
    if(i%rows%2) out.push('<rect x="'+(x+1)+'" y="'+(y-3)+'" width="'+(6+c.a*6)+'" height="6" fill="#eee"/>');
    out.push(svgText(x+5,y+1,i+1,2.65,'text-anchor="middle" fill="#555"'));
    bubbles.forEach(([bx,by],j)=>{
      out.push('<circle cx="'+bx+'" cy="'+by+'" r="2.05" fill="white" stroke="#555" stroke-width=".23"/>');
      out.push(svgText(bx,by+.75,letters[j],2.15,'text-anchor="middle" fill="#777"'));
    });
  });
  out.push(qrPanel('DIVE:'+c.n+':'+c.a,14.5,257,26.5));
  field(41.5,261.5,152,8.5,'Nome',p.name||'');
  field(41.5,272.7,42,8.5,'Data');
  field(85,272.7,108.5,8.5,'Assinatura');
  return out.join('');
}

function sheet(c, people) {
  const svg = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 210 297" role="img" aria-label="Folha de respostas"><rect width="210" height="297" fill="white"/><g fill="#000" font-family="Arial, sans-serif">'];
  const marks=c.half?[...halfMarks,...halfMarks.map(([x,y])=>[x,y+halfHeight])]:fiducials;
  svg.push(...marks.map(([x,y])=>'<rect x="'+(x-2)+'" y="'+(y-2)+'" width="4" height="4"/>'));
  if (!c.half) return [...svg,framedSheet(c,people[0]),'</g></svg>'].join('');
  for (const [slot,p] of people.entries()) {
    const top = slot*halfHeight;
    const bounded=(value,max)=>String(value).length>max ? 'textLength="112" lengthAdjust="spacingAndGlyphs"' : '';
    if(c.logo) svg.push('<image x="175" y="'+(top+4)+'" width="18" height="13" href="'+esc(c.logo)+'" preserveAspectRatio="xMidYMid meet"/>');
    const title=c.labels[0]||'Folha de respostas';
    svg.push(svgText(14,top+20,title,5,'font-weight="700" '+bounded(title,32)));
    c.labels.slice(1).forEach((s,i) => svg.push(svgText(14,top+27+i*5,s,3.5,bounded(s,48))));
    const name='Nome: '+(p.name||'________________________________');
    svg.push(svgText(14,top+46,name,3.3,bounded(name,48)));
    if (c.id!=='none') {
      const id='ID: '+(p.id?idValue(p.id,c.id):'_____________________');
      svg.push(svgText(14,top+53,id,3.3,bounded(id,48)));
      svg.push(idPanel(c,p,top));
    }
    svg.push(svgText(14,top+62,'Preencha completamente uma única bolha por questão.',3.2));
    svg.push(svgText(14,top+70,'Data: ____/____/________',3.1));
    svg.push(svgText(68,top+70,'Assinatura: ______________________________',3.1));
    svg.push(svgText(196,top+20,c.n+' questões','3.4','text-anchor="end"'));
    for (const [i,{x,y,bubbles}] of locations(c.n,c.a,c.half,slot).entries()) {
      svg.push(svgText(x,y+1.1,i+1,3.1,'font-weight="700"'));
      bubbles.forEach(([bx,by],j) => {
        svg.push('<circle cx="'+bx+'" cy="'+by+'" r="2.45" fill="none" stroke="#000" stroke-width=".38"/>');
        svg.push(svgText(bx,by+.92,letters[j],2.45,'text-anchor="middle" fill="#999"'));
      });
    }
  }
  if(c.half) svg.push('<path d="M8 148.5h194" stroke="#666" stroke-width=".3" stroke-dasharray="2 2"/>');
  return svg.join('')+'</g></svg>';
}

async function downloadSheetsPDF(config, people, perPage) {
  await library('vendor/exam/jspdf.js');
  if (config.logo === defaultLogo) {
    const response = await fetch(defaultLogo);
    if (!response.ok) throw new Error('Não foi possível carregar o brasão do CEBM.');
    const logo = await response.blob();
    config = {...config, logo: await new Promise((resolve,reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(logo);
    })};
  }
  const pdf = new window.jspdf.jsPDF({unit:'mm',format:'a4',compress:true});
  const canvas = document.createElement('canvas');
  canvas.width = 210*8;
  canvas.height = 297*8;
  const ctx = canvas.getContext('2d');
  for (let start=0; start<people.length; start+=perPage) {
    const drawing = sheet(config, people.slice(start,start+perPage))
      .replace('<svg ', '<svg width="1680" height="2376" ');
    const url = URL.createObjectURL(new Blob([drawing],{type:'image/svg+xml;charset=utf-8'}));
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      ctx.drawImage(image,0,0);
      if (start) pdf.addPage();
      pdf.addImage(canvas,'PNG',0,0,210,297,undefined,'FAST');
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  pdf.save('folhas-respostas.pdf');
}

async function tableRows(file) {
  await library('xlsx.js');
  const source = /\.csv$/i.test(file.name) ? await file.text() : await file.arrayBuffer();
  const workbook = XLSX.read(source,{type:typeof source==='string'?'string':'array',raw:true});
  return XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]],{header:1,raw:false,defval:''});
}
async function participants(file) {
  if (!file) return [];
  const rows = await tableRows(file);
  if (/^(id|identificaç[aã]o|matrícula)$/i.test(String(rows[0]?.[0]).trim())) rows.shift();
  const people = rows.filter(row=>row.some(Boolean)).map(row=>({
    id:String(row[0]??'').trim(),name:row.slice(1,3).join(' ').trim()
  }));
  if (!people.length || people.some(p=>!p.id||!p.name)) throw new Error('A planilha deve conter ID e nome em cada linha.');
  return people;
}
const rosterBankKey='folha-certa-turmas-v1';
const cataloguedRosters=[
  'CHOE - 2026-2027','CFO - 2025-2027',
  ...[4,5,6,7].map(n=>'CFP - '+n+'ºPEL - 2026-2027')
];

function savedRosters() {
  try {return new Map(JSON.parse(localStorage.getItem(rosterBankKey)||'[]'));}
  catch {return new Map();}
}

async function readRosterWorkbook(file) {
  const name=file.name.replace(/\.xlsx$/i,'').trim().replace(/^(CFP - [4-7])PEL( - 2026-2027)$/,'$1ºPEL$2');
  if(!cataloguedRosters.includes(name)) {
    return {name,people:await participants(file),ignored:0};
  }
  await library('xlsx.js');
  const workbook=XLSX.read(await file.arrayBuffer(),{type:'array',sheets:0});
  const sheet=workbook.Sheets[workbook.SheetNames[0]];
  const occupiedRows=new Set();
  for(const cell of Object.keys(sheet)) {
    const match=cell.match(/^[ABC]([1-9]\d*)$/);
    if(match&&sheet[cell].v!==undefined&&sheet[cell].v!=='') occupiedRows.add(Number(match[1]));
  }
  const rows=[...occupiedRows].sort((a,b)=>a-b).map(row=>
    ['A','B','C'].map(col=>String(sheet[col+row]?.w??sheet[col+row]?.v??'').trim())
  );
  const header=rows.findIndex(row=>row.slice(0,3).join('|').toLowerCase()==='id|nome|sobrenome');
  if(header<0) throw new Error('Cabeçalho ID, Nome e Sobrenome não encontrado na primeira aba.');
  const entries=rows.slice(header+1);
  const people=entries.filter(([id,first,last])=>/^\d{7}-\d-\d{2}$/.test(id)&&(first||last))
    .map(([id,first,last])=>({id,name:[first,last].filter(Boolean).join(' ')}));
  if(!people.length) throw new Error('Nenhuma matrícula válida encontrada na primeira aba.');
  return {name,people,ignored:entries.length-people.length};
}

function rosterBankFields() {
  return '<div class="stack"><label>Turma cadastrada<select data-roster-bank></select></label>'+
    '<label>Cadastrar turmas neste navegador <small>(Excel .xlsx)</small><input data-roster-files type="file" accept=".xlsx" multiple></label>'+
    '<p class="hint" data-roster-status role="status">Selecione as planilhas uma vez neste navegador para reutilizá-las nas duas telas.</p></div>';
}

function connectRosterBank(form,onChange) {
  const select=form.querySelector('[data-roster-bank]');
  const input=form.querySelector('[data-roster-files]');
  const status=form.querySelector('[data-roster-status]');
  function draw(selected) {
    const bank=savedRosters();
    const names=new Set([...cataloguedRosters,...bank.keys()]);
    select.replaceChildren(new Option('Selecionar turma ou usar arquivo avulso',''));
    for(const name of names) {
      const saved=bank.get(name);
      const option=new Option(name+(saved?' · '+saved.length+' participantes':' · aguardando cadastro'),name);
      option.disabled=!saved;
      select.add(option);
    }
    select.value=selected||'';
  }
  draw('');
  select.onchange=onChange;
  input.onchange=async ()=>{
    const files=[...input.files];
    if(!files.length) return;
    input.disabled=true;
    status.textContent='Lendo planilhas…';
    const messages=[];
    const imported=[];
    try {
      for(const file of files) {
        try {
          if(!/\.xlsx$/i.test(file.name)) throw new Error('Use um arquivo .xlsx.');
          imported.push(await readRosterWorkbook(file));
        } catch(error) {
          messages.push(file.name+': '+error.message);
        }
      }
      if(imported.length) {
        const bank=savedRosters();
        for(const {name,people} of imported) bank.set(name,people);
        localStorage.setItem(rosterBankKey,JSON.stringify([...bank]));
        const selected=imported.length===1?imported[0].name:select.value;
        draw(selected);
        if(selected&&form.isConnected) onChange();
        const omitted=imported.reduce((sum,entry)=>sum+entry.ignored,0);
        messages.unshift(imported.length+' turma(s) cadastrada(s) neste navegador.'+
          (omitted?' '+omitted+' linha(s) sem matrícula válida ignorada(s).':''));
      }
    } catch {
      messages.push('O navegador não conseguiu salvar as turmas. Use a importação avulsa.');
    } finally {
      status.textContent=messages.join(' ');
      input.value='';
      input.disabled=false;
    }
  };
  return select;
}

function showSheets() {
  $('view').innerHTML = '<div class="layout"><form class="panel" id="sheets"><h2>Dados da avaliação</h2><div class="fields">'+
    ['Título da prova','Instituição','Turma ou disciplina','Data ou observação'].map((l,i)=>'<label class="'+(!i?'full':'')+'">'+l+'<input id="label'+i+'" maxlength="'+100+'" '+(!i?'required placeholder="Ex.: Avaliação de Ciências"':'placeholder="Opcional"')+'></label>').join('')+
    dimensions()+'<label class="check full"><input type="checkbox" id="half"> Duas folhas por página</label></div>'+
    '<div class="section stack"><h2>Participantes</h2><label>Identificação<select id="identification">'+range(6).map(i=>'<option '+(i===3?'selected':'')+' value="'+(i+2)+'">Numérico, '+(i+2)+' dígitos</option>').join('')+'<option value="text">Alfanumérico ou numérico longo</option><option value="none">Somente nome</option></select></label>'+
    rosterBankFields()+'<label>Importar participantes <small>(arquivo avulso)</small><input type="file" id="people" accept=".csv,.xlsx"></label>'+
    '<div class="hint">Colunas: ID, nome e sobrenome. IDs numéricos curtos recebem zeros à esquerda.</div><label>Substituir o brasão do CEBM <small>(opcional)</small><input type="file" id="logo" accept="image/png,image/jpeg,image/webp"></label><div class="row"><button type="button" id="sample">Exemplo CSV</button><button type="button" id="sample-xlsx">Exemplo Excel</button></div></div>'+
    '<div class="actions"><button class="primary">Baixar PDF</button><button type="submit" id="sheet-print">Imprimir</button></div><p id="sheet-status" role="status"></p></form>'+
    '<section class="panel"><div class="preview-head"><h2>Prévia da folha</h2><span class="meta" id="paper-meta"></span></div><div class="preview-box"><div class="preview-page" id="paper"></div></div></section></div>';
  currentLogo='';
  let people=[];
  let loadID=0;
  function refresh() {
    $('half').disabled=Number($('count').value)>30;
    if ($('half').disabled) $('half').checked=false;
    const c=config();
    const first=people[0]||{};
    $('paper').innerHTML=sheet(c,c.half?[first,people[1]||{}]:[first]);
    $('paper-meta').textContent='A4 · '+c.n+' questões · '+c.a+' alternativas';
  }
  $('sample').onclick=()=>save('participantes.csv','ID,NOME,SOBRENOME\n1001,Ana,Silva\n1002,João,Souza\n','text/csv;charset=utf-8');
  $('sample-xlsx').onclick=async ()=>{
    try {
      await library('xlsx.js');
      const workbook=XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook,XLSX.utils.aoa_to_sheet([['ID','NOME','SOBRENOME'],['1001','Ana','Silva'],['1002','João','Souza']]),'Participantes');
      XLSX.writeFile(workbook,'participantes.xlsx');
    } catch(e) { if($('sheet-status')) $('sheet-status').textContent=e.message; }
  };
  $('logo').onchange=e=>{
    const input=e.target;
    currentLogo='';
    const file=input.files[0];
    if(!file) {refresh();return;}
    const reader=new FileReader();
    reader.onload=()=>{
      if(!input.isConnected||input.files[0]!==file) return;
      currentLogo=reader.result;
      refresh();
    };
    reader.readAsDataURL(file);
  };
  library('qrcode.js').then(()=>{if ($('paper')) refresh();}).catch(()=>{});
  $('sheets').oninput=refresh;
  const rosterSelect=connectRosterBank($('sheets'),()=>{
    $('people').value='';
    loadParticipants(true);
  });
  $('people').onchange=()=>{
    rosterSelect.value='';
    loadParticipants(false);
  };
  async function loadParticipants(fromBank) {
    const id=++loadID;
    const status=$('sheet-status');
    const input=$('people');
    const buttons=$('sheets').querySelectorAll('[type="submit"], .primary');
    buttons.forEach(button=>button.disabled=true);
    people=[];
    try {
      const data=fromBank?savedRosters().get(rosterSelect.value)||[]:await participants(input.files[0]);
      if(data.length) await library('qrcode.js');
      if (id!==loadID||!input.isConnected) return;
      people=data;
      if(fromBank&&data.some(person=>!/^[0-9]{1,7}$/.test(person.id))) $('identification').value='text';
      status.className='hint';
      status.textContent=people.length?people.length+' participante(s) carregado(s).':'';
    } catch(e) {
      if (id!==loadID||!input.isConnected) return;
      status.className='error';
      status.textContent=e.message;
      $('people').value='';
    } finally {
      if(id===loadID&&input.isConnected) {
        buttons.forEach(button=>button.disabled=false);
        refresh();
      }
    }
  }
  $('sheets').onsubmit=async e=>{
    e.preventDefault();
    const c=config();
    const fixed=/^[2-7]$/.test(c.id);
    if(people.some(p=>c.id!=='none'&&(fixed ? (!/^\d+$/.test(p.id)||p.id.length>Number(c.id)) : (/\s/.test(p.id)||p.id.length>100)))) {
      $('sheet-status').className='error';
      $('sheet-status').textContent=fixed?'Os IDs devem ter apenas dígitos e caber no formato selecionado.':'Os IDs devem ter até 100 caracteres e nenhum espaço.';
      return;
    }
    const list=people.length?people:c.half?[{},{}]:[{}];
    const per=c.half?2:1;
    try { await library('qrcode.js'); } catch (error) {
      $('sheet-status').textContent=error.message;
      return;
    }
    if (e.submitter?.id==='sheet-print') {
      print(range(Math.ceil(list.length/per)).map(i=>'<div class="printed">'+sheet(c,list.slice(i*per,i*per+per))+'</div>').join(''));
      return;
    }
    const form=e.currentTarget;
    const button=form.querySelector('.primary');
    const status=form.querySelector('#sheet-status');
    const roster=form.querySelector('#people');
    if (button.disabled) return;
    button.disabled=true;
    roster.disabled=true;
    status.className='hint';
    status.textContent='Gerando PDF…';
    try {
      await downloadSheetsPDF(c,list,per);
      if (status.textContent==='Gerando PDF…') status.textContent='PDF gerado.';
    } catch(error) {
      status.className='error';
      status.textContent=error.message || 'Não foi possível gerar o PDF.';
    } finally {
      roster.disabled=false;
      button.disabled=false;
    }
  };
  refresh();
}

function keyText(key,a,half) {
  return '# Folha Certa | alternativas='+a+' | folhas='+ (half?2:1)+'\n'+key.map((v,i)=>(i+1)+','+v).join('\n')+'\n';
}
function showKey() {
  $('view').innerHTML='<form id="key-form" class="panel"><h2>Configuração</h2><div class="fields">'+dimensions()+
    '<label class="check full"><input id="half" type="checkbox"> Cartões com duas folhas por página</label></div>'+
    '<div class="section"><h2>Respostas corretas</h2><div id="choices" class="scroll"></div></div>'+
    '<div class="actions"><button class="primary">Baixar gabarito TXT</button></div><p id="key-status" role="status"></p></form>';
  let selections=[];
  function draw() {
    const c=config();
    $('half').disabled=c.n>30;
    if ($('half').disabled) $('half').checked=false;
    $('choices').innerHTML=range(c.n).map(i=>'<div class="choice" role="group" aria-label="Questão '+(i+1)+'"><b>'+ (i+1)+'</b>'+
      [...letters.slice(0,c.a)].map(v=>'<label><input type="radio" name="q'+i+'" value="'+v+'" '+(selections[i]===v?'checked':'')+'> '+v+'</label>').join('')+'</div>').join('');
  }
  $('count').onchange=draw;
  $('alternatives').onchange=draw;
  $('choices').onchange=e=>{selections[Number(e.target.name.slice(1))]=e.target.value;};
  $('key-form').onsubmit=e=>{
    e.preventDefault();
    const c=config();
    const key=range(c.n).map(i=>selections[i]);
    const missing=key.findIndex(v=>!v||!letters.slice(0,c.a).includes(v));
    $('key-status').className=missing<0?'hint':'error';
    $('key-status').textContent=missing<0?'Gabarito exportado.':'Selecione a resposta da questão '+(missing+1)+'.';
    if(missing<0) save('gabarito.txt',keyText(key,c.a,c.half));
  };
  draw();
}

async function readDoc(file) {
  if (!/\.docx$/i.test(file.name)) return file.text();
  await library('mammoth.js');
  return (await mammoth.extractRawText({arrayBuffer:await file.arrayBuffer()})).value;
}

function parseKey(source) {
  const meta=source.match(/^# Folha Certa \| alternativas=([3-5]) \| folhas=([12])/m);
  const text=source.split(/\r?\n/).filter(l=>!l.trim().startsWith('#')).join('\n').trim().toUpperCase();
  const lines=text.split(/\r?\n/).filter(l=>l.trim());
  const numbered=lines.map(line=>line.trim().match(/^(\d+)\s*[,.:;\-\s]\s*([A-E])$/));
  const key=numbered.every((match,i)=>match&&Number(match[1])===i+1)
    ? numbered.map(m=>m[2]) : text.split(/[\s,;]+/);
  if(!key.length||key.length>100||key.some(v=>!(/^[A-E]$/).test(v))) {
    throw new Error('Use uma sequência de A a E ou linhas como 1,A e 2,B.');
  }
  const details={};
  for(const [,field,value] of source.matchAll(/^# (Turma|Prova|Disciplina): ([^\r\n]+)$/gm)) {
    details[field]=value.trim();
  }
  return {key,a:meta?Number(meta[1]):null,half:meta?meta[2]==='2':null,details};
}

function readMarkers(image, cut) {
  const {width:w,height:h,data}=image;
  const pageHeight=cut?halfHeight:297;
  const markerWidth=4*w/210, markerHeight=4*h/pageHeight;
  const points=(cut?halfMarks:fiducials).map(([mx,my])=>{
    const cx=w*mx/210,cy=h*my/pageHeight;
    const left=Math.max(0,Math.floor(cx-w*.055)),top=Math.max(0,Math.floor(cy-h*.055));
    const width=Math.min(w,Math.ceil(cx+w*.055))-left;
    const height=Math.min(h,Math.ceil(cy+h*.055))-top;
    const ink=new Uint8Array(width*height);
    for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
      const i=4*((top+y)*w+left+x);
      ink[y*width+x]=data[i]+data[i+1]+data[i+2]<330;
    }
    let best=null,bestRank=Infinity;
    const queue=new Int32Array(ink.length);
    for(let start=0;start<ink.length;start++) {
      if(!ink[start]) continue;
      ink[start]=0;
      queue[0]=start;
      let count=1,sx=0,sy=0,minX=width,maxX=0,minY=height,maxY=0;
      for(let read=0;read<count;read++) {
        const i=queue[read],x=i%width,y=Math.floor(i/width);
        sx+=x; sy+=y;
        minX=Math.min(minX,x); maxX=Math.max(maxX,x);
        minY=Math.min(minY,y); maxY=Math.max(maxY,y);
        for(const next of [x>0?i-1:-1,x<width-1?i+1:-1,i-width,i+width]) {
          if(ink[next]) {
            ink[next]=0;
            queue[count++]=next;
          }
        }
      }
      const bw=maxX-minX+1,bh=maxY-minY+1;
      if(minX===0||minY===0||maxX===width-1||maxY===height-1) continue;
      if(bw<markerWidth*.65||bw>markerWidth*1.45||bh<markerHeight*.65||bh>markerHeight*1.45) continue;
      const density=count/(bw*bh);
      // A finder pattern from the nearby QR has a hollow border. The fiducial is solid.
      if(density<.75) continue;
      const x=left+sx/count,y=top+sy/count;
      const rank=Math.abs(bw/markerWidth-1)+Math.abs(bh/markerHeight-1)+
        (1-density)+Math.hypot((x-cx)/w,(y-cy)/h)*10;
      if(rank<bestRank){bestRank=rank;best=[x,y];}
    }
    return best;
  });
  if(points.some(p=>!p)) throw new Error('marcas de alinhamento não encontradas. Digitalize a folha inteira, com as quatro marcas visíveis.');
  return points;
}

function scanPage(canvas,c) {
  const image=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height);
  const cut=c.half && image.width>image.height*1.1;
  const p=readMarkers(image,cut);
  function point(bx,by) {
    const u=(bx-9)/192,v=(by-9)/(cut?130.5:279);
    const x=(1-v)*((1-u)*p[0][0]+u*p[1][0])+v*((1-u)*p[2][0]+u*p[3][0]);
    const y=(1-v)*((1-u)*p[0][1]+u*p[1][1])+v*((1-u)*p[2][1]+u*p[3][1]);
    return [Math.round(x),Math.round(y)];
  }
  function fill(bx,by,r=1.55) {
    let count=0,total=0;
    for(let dy=-r;dy<=r;dy+=.3) for(let dx=-r;dx<=r;dx+=.3) {
      if(Math.hypot(dx,dy)>r) continue;
      const [x,y]=point(bx+dx,by+dy);
      const i=4*(y*image.width+x);
      const red=image.data[i],green=image.data[i+1],blue=image.data[i+2];
      // Luminance keeps dark blue pen detectable even when its blue channel is bright.
      if(.299*red+.587*green+.114*blue<150) count++;
      total++;
    }
    return count/total;
  }
  function marked(bubbles,r) {
    const ranked=bubbles.map(([x,y],i)=>[fill(x,y,r),i]).sort((a,b)=>b[0]-a[0]);
    if(ranked[0][0]<.20) return -1;
    if(ranked[0][0]<.42||ranked[1][0]>.30||ranked[0][0]-ranked[1][0]<.22) return -2;
    return ranked[0][1];
  }
  function readQR(left,top,width) {
    const size=240;
    const pixels=new Uint8ClampedArray(size*size*4);
    let ink=0;
    for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
      const [sx,sy]=point(left+x*width/size,top+y*width/size);
      const src=4*(sy*image.width+sx),dest=4*(y*size+x);
      const red=image.data[src]??255,green=image.data[src+1]??255,blue=image.data[src+2]??255;
      pixels[dest]=red;
      pixels[dest+1]=green;
      pixels[dest+2]=blue;
      pixels[dest+3]=255;
      if(red+green+blue<330) ink++;
    }
    const hasInk=ink>size*size*.025;
    const qr=hasInk&&typeof jsQR==='function'&&jsQR(pixels,size,size,{inversionAttempts:'dontInvert'});
    let value='';
    try {if(qr) value=decodeURIComponent(qr.data).trim();} catch { /* Leave malformed codes for review. */ }
    return {value,hasInk};
  }
  function readID(top) {
    const flags=range(5).filter(i=>fill(143+i*7,top+18.3,.7)>.8);
    if(flags.length===1) {
      const digits=range(flags[0]+2).map(col=>marked(range(10).map(d=>{
        const [x,y]=idBubble(col,d);
        return [x,y+top];
      }),.95));
      const id=digits.every(n=>n>=0)?digits.join(''):'';
      return {id,needsID:!id&&digits.some(digit=>digit!==-1)};
    }
    const {value:id,hasInk}=readQR(138,top+20,46);
    return {id,needsID:!id&&hasInk};
  }
  const layout=!cut&&readQR(14.5,257,26.5).value.match(/^DIVE:(\d+):([3-5])$/);
  if(layout&&(c.half||Number(layout[1])!==c.n||Number(layout[2])!==c.a)) {
    throw new Error('o formato indicado no cartão diverge do gabarito. Confira o número de questões, alternativas e cartões por página.');
  }
  const framed=Boolean(layout)||(!c.half && [100.5,257.5].every(y=>
    [28,65,105,145,180].filter(x=>
      [-1,-.5,0,.5,1].some(offset=>fill(x,y+offset,.3)>.65)
    ).length>=4
  ));
  return range(c.half&&!cut?2:1).map(slot=>({
    ...readID(framed?21:slot*halfHeight),
    answers:(framed?framedLocations(c.n,c.a):locations(c.n,c.a,c.half,slot)).map(({bubbles})=>{
      const index=marked(bubbles);
      return index===-1?'':index===-2?'?':letters[index];
    })
  }));
}

async function* pages(file) {
  if (/\.pdf$/i.test(file.name)) {
    await library('pdf.js');
    pdfjsLib.GlobalWorkerOptions.workerSrc='pdf.worker.js';
    const task=pdfjsLib.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false});
    try {
      const pdf=await task.promise;
      for(let i=1;i<=pdf.numPages;i++){
        const page=await pdf.getPage(i);
        const base=page.getViewport({scale:1});
        const viewport=page.getViewport({scale:1200/base.width});
        const canvas=document.createElement('canvas');
        canvas.width=Math.ceil(viewport.width);
        canvas.height=Math.ceil(viewport.height);
        await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise;
        yield canvas;
      }
    } finally {await task.destroy();}
  } else {
    const bitmap=await createImageBitmap(file);
    try {
      const canvas=document.createElement('canvas');
      canvas.width=1200;
      canvas.height=Math.round(1200*bitmap.height/bitmap.width);
      canvas.getContext('2d',{alpha:false}).drawImage(bitmap,0,0,canvas.width,canvas.height);
      yield canvas;
    } finally {bitmap.close();}
  }
}

function participantForID(people,id) {
  const exact=people.find(person=>person.id===id);
  if(exact) return exact;
  const numeric=/^\d+$/.test(id)?people.filter(person=>/^\d+$/.test(person.id)&&person.id.padStart(id.length,'0')===id):[];
  return numeric.length===1?numeric[0]:{id};
}

async function checkGraderVersion() {
  const current=document.querySelector('script[src^="app.js"]')?.getAttribute('src');
  const url=new URL('index.html',location.href);
  url.searchParams.set('verificar',Date.now());
  let latest;
  try {
    const response=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(2500)});
    if(response.ok) {
      const html=new DOMParser().parseFromString(await response.text(),'text/html');
      latest=html.querySelector('script[src^="app.js"]')?.getAttribute('src');
    }
  } catch {
    // A loaded copy can still grade locally when the site is unreachable.
  }
  if(current&&latest&&current!==latest) {
    throw new Error('Há uma versão mais recente do corretor. Recarregue a página e corrija os arquivos novamente antes de exportar.');
  }
}

function showGrader() {
  $('view').innerHTML='<div class="layout"><form class="panel stack" id="grade-form"><h2>Arquivos da correção</h2>'+
    '<label>Cartões digitalizados<input id="scans" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" multiple required></label>'+
    '<label>Gabarito<input id="key-file" type="file" accept=".txt,.docx" required></label>'+
    rosterBankFields()+'<label>Participantes em ordem de digitalização <small>(opcional)</small><input id="roster" type="file" accept=".xlsx,.csv"></label>'+
    '<div class="fields"><label>Alternativas<select id="grade-a"><option>3</option><option>4</option><option selected>5</option></select></label>'+
    '<label>Folhas por página<select id="grade-half"><option>1</option><option>2</option></select></label></div>'+
    '<p class="hint">Digitalize com as quatro marcas visíveis. Em páginas com dois cartões, você pode digitalizar a página inteira ou cortar e digitalizar cada cartão na horizontal.</p>'+
    '<details><summary>Identificação da avaliação nos relatórios</summary><div class="stack">'+
    '<label>Instituição<input id="grade-school" value="Centro de Ensino Bombeiro Militar" maxlength="100"></label>'+
    '<label>Turma ou curso<input id="grade-course" maxlength="100"></label>'+
    '<label>Prova ou disciplina<input id="grade-exam" maxlength="100"></label></div></details>'+
    '<div class="actions"><button id="grade-start" class="primary">Corrigir arquivos</button></div><p id="grade-status" role="status"></p></form>'+
    '<section class="panel"><h2>Resultados da correção</h2><div id="grade-results"><p class="hint">Adicione os cartões e o gabarito para começar.</p></div></section></div>';
  const form=$('grade-form');
  const rosterSelect=connectRosterBank(form,()=>{$('roster').value='';});
  $('roster').onchange=()=>{rosterSelect.value='';};
  const status=$('grade-status');
  const result=$('grade-results');
  const button=$('grade-start');
  const filledFromKey=new Map();
  form.onsubmit=async e=>{
    e.preventDefault();
    const files=[...$('scans').files];
    const keyFile=$('key-file').files[0],roster=$('roster').files[0];
    const savedPeople=savedRosters().get(rosterSelect.value);
    const a=Number($('grade-a').value),half=$('grade-half').value==='2';
    button.disabled=true;
    status.className='hint';
    status.textContent='Lendo arquivos…';
    result.innerHTML='';
    try {
      await checkGraderVersion();
      if(!form.isConnected) return;
      const parsed=parseKey(await readDoc(keyFile));
      const key=parsed.key;
      const c={a:parsed.a??a,half:parsed.half??half,n:key.length};
      if((c.half&&c.n>30)||key.some(v=>!letters.slice(0,c.a).includes(v))) throw new Error('Confira o número de alternativas e o formato de página no gabarito.');
      for(const [id,value] of [
        ['grade-course',parsed.details['Turma']],
        ['grade-exam',parsed.details['Prova']||parsed.details['Disciplina']]
      ]) {
        const field=$(id);
        if(!field.value.trim()||field.value===filledFromKey.get(id)) {
          field.value=(value||'').slice(0,field.maxLength);
          filledFromKey.set(id,field.value);
        }
      }
      const people=savedPeople||await participants(roster);
      await library('jsqr.js');
      const results=[],errors=[];
      let index=0;
      for(const file of files) {
        let page=0;
        try {
          for await(const canvas of pages(file)){
            if(!form.isConnected) return;
            const label=file.name+' · página '+(++page);
            status.textContent='Processando '+label+'…';
            let detected;
            try {detected=scanPage(canvas,c);}
            catch(err) {
              errors.push(label+': '+err.message);
              index+=c.half&&canvas.width<=canvas.height*1.1?2:1;
              continue;
            }
            detected.forEach(({id,needsID,answers},j)=>{
              const position=index++;
              const person=id?participantForID(people,id):needsID?undefined:people[position];
              if(c.half&&j===1&&people.length&&index>people.length&&!id&&!needsID&&!answers.some(Boolean)) return;
              const scan=reportScan(canvas,c.half&&detected.length===2,j);
              results.push({label:label+(c.half?' · cartão '+(j+1):''),number:position+1,person,requiresID:Boolean(id||needsID),answers,scan});
            });
          }
        } catch(err) {errors.push(file.name+': '+err.message);}
      }
      if(!form.isConnected) return;
      status.textContent=results.length+' cartão(ões) processado(s).';
      renderResults(result,results,key,c.a,errors,people);
    } catch(err) {status.className='error';status.textContent=err.message;}
    finally {button.disabled=false;}
  };
}
function renderResults(target,results,key,a,errors,people) {
  const score=row=>row.answers.filter((v,i)=>v===key[i]).length;
  const flagged=row=>row.answers.filter(v=>v==='?').length;
  function update() {
    const active=results.filter(row=>!row.excluded);
    const idCounts=new Map();
    for(const row of active) {
      const id=row.person?.id;
      if(id) idCounts.set(id,(idCounts.get(id)||0)+1);
    }
    let pendingID=false;
    let pendingAnswers=0;
    results.forEach((row,i)=>{
      const id=row.person?.id;
      const issue=row.requiresID&&!id?'Identificação pendente':idCounts.get(id)>1?'ID repetido':'';
      const review=flagged(row);
      if(!row.excluded) {
        if(issue) pendingID=true;
        pendingAnswers+=review;
      }
      summaries[i].textContent=(row.person?.name||'Cartão '+row.number)+(id?' · ID '+id:'')+
        ' · '+score(row)+'/'+key.length+' acertos · '+review+' para revisar'+
        (row.excluded?' · Excluído do relatório':issue?' · '+issue:'');
    });
    const average=active.length?active.reduce((sum,item)=>sum+score(item),0)/active.length:0;
    target.querySelector('[data-average]').textContent=active.length+' cartão(ões) no relatório · média '+average.toLocaleString('pt-BR',{maximumFractionDigits:2})+'/'+key.length;
    const notices=[];
    if(pendingID) notices.push('Corrija os IDs pendentes ou repetidos, ou exclua os cartões correspondentes.');
    if(pendingAnswers) notices.push('Confira as '+pendingAnswers+' marcação(ões) indicadas como Revisar antes de exportar.');
    const partialPending=partialExport&&!partialExport.checked;
    if(partialPending) notices.push('Há páginas ou arquivos sem correção. Corrija o lote novamente ou autorize a exportação parcial.');
    target.querySelector('[data-review-status]').textContent=notices.join(' ');
    exportButtons.forEach(button=>button.disabled=!active.length||pendingID||pendingAnswers>0||partialPending||exporting);
  }
  target.innerHTML=errors.map(message=>'<p class="error">'+esc(message)+'</p>').join('')+
    (results.length?'<p class="meta" data-average></p><p class="error" data-review-status role="status"></p><div class="stack">'+results.map((row,i)=>'<details><summary data-summary="'+i+'"></summary><p class="hint">'+esc(row.label)+'</p><label class="check"><input type="checkbox" data-exclude="'+i+'"> Excluir do relatório</label>'+
      '<label>ID do cartão<input type="text" autocomplete="off" data-card-id="'+i+'" value="'+esc(row.person?.id)+'"></label>'+
      '<details><summary>Ver cartão digitalizado</summary><img loading="lazy" src="'+row.scan.url+'" alt="Cartão digitalizado" width="'+row.scan.width+'" height="'+row.scan.height+'" style="max-width:100%;height:auto"></details>'+
      '<div class="fields scroll">'+row.answers.map((answer,j)=>'<label>Questão '+(j+1)+' · gabarito '+key[j]+'<select data-row="'+i+'" data-answer="'+j+'">'+
      ['', '?',...letters.slice(0,a)].map(v=>'<option value="'+v+'" '+(v===answer?'selected':'')+'>'+(v==='?'?'Revisar':v||'Em branco')+'</option>').join('')+'</select></label>').join('')+'</div></details>').join('')+
      '</div>'+(errors.length?'<label class="check"><input type="checkbox" data-partial-export> Exportar somente as folhas corrigidas</label>':'')+
      '<div class="actions"><button type="button" data-grade-export="xlsx" class="primary">Baixar Excel</button><button type="button" data-grade-export="list">Baixar lista PDF</button><button type="button" data-grade-export="report">Baixar relatório PDF</button></div><p class="hint" data-export-status role="status"></p>':'<p>Nenhum cartão pôde ser corrigido.</p>');
  if(!results.length) return;
  const summaries=[...target.querySelectorAll('[data-summary]')];
  const exportButtons=[...target.querySelectorAll('[data-grade-export]')];
  const partialExport=target.querySelector('[data-partial-export]');
  let exporting=false;
  update();
  target.onchange=e=>{
    if(e.target===partialExport) update();
    if(e.target.dataset.exclude!==undefined){
      results[Number(e.target.dataset.exclude)].excluded=e.target.checked;
      update();
    }
    if(e.target.dataset.cardId!==undefined){
      const row=results[Number(e.target.dataset.cardId)];
      const id=e.target.value.trim();
      row.person=id?participantForID(people,id):undefined;
      e.target.value=row.person?.id||'';
      update();
    }
    if(e.target.dataset.answer!==undefined){
      const i=Number(e.target.dataset.row);
      results[i].answers[Number(e.target.dataset.answer)]=e.target.value;
      update();
    }
  };
  exportButtons.forEach(button=>button.onclick=async ()=>{
    if(button.disabled) return;
    const rows=results.filter(row=>!row.excluded).map(row=>({...row,answers:[...row.answers],points:score(row)}));
    const labels=['grade-school','grade-course','grade-exam'].map(id=>$(id).value.trim());
    const status=target.querySelector('[data-export-status]');
    exporting=true;
    exportButtons.forEach(item=>item.disabled=true);
    status.className='hint';
    status.textContent='Preparando arquivo…';
    try {
      await checkGraderVersion();
      if(!status.isConnected) return;
      await exportGradeResult(button.dataset.gradeExport,rows,key,labels,a);
      status.textContent='Arquivo gerado.';
    } catch(error) {
      status.className='error';
      status.textContent=error.message;
    } finally {
      exporting=false;
      if(status.isConnected) update();
    }
  });
}

function showTutorial() {
  $('view').replaceChildren($('tutorial-content').content.cloneNode(true));
}

function route(){
  const requested=location.hash.slice(1);
  if(requested==='ensino') {
    location.replace('ensino/');
    return;
  }
  const page=Object.hasOwn(views,requested)?requested:'folhas';
  const [title,description]=views[page];
  $('title').textContent=title;
  $('description').textContent=description;
  const section={tutorial:'Ajuda',corretor:'Avaliações'}[page]||'Ferramentas';
  $('crumb').textContent=section+' / '+title;
  document.querySelectorAll('nav a').forEach(a=>{
    if(a.hash==='#'+page) a.setAttribute('aria-current','page');
    else a.removeAttribute('aria-current');
  });
  ({folhas:showSheets,gabarito:showKey,formatador:showWordFormatter,corretor:showGrader,tutorial:showTutorial})[page]();
}
addEventListener('hashchange',route);
route();
