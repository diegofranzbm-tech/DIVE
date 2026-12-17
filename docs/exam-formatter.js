'use strict';

const examDependencies=['html2canvas','jspdf','katex'];
let examStyles;
function loadExamStyles() {
  if(!examStyles) {
    examStyles=new Promise((resolve,reject)=>{
      const link=document.createElement('link');
      link.rel='stylesheet';
      link.href='vendor/exam/katex.css';
      link.onload=resolve;
      link.onerror=()=>{
        link.remove();
        examStyles=null;
        reject(new Error('Não foi possível carregar os estilos das fórmulas.'));
      };
      document.head.append(link);
    });
  }
  return examStyles;
}

const examElements=new Set('P DIV SPAN STRONG B EM I U S SUB SUP BR TABLE TBODY THEAD TR TH TD IMG UL OL LI H1 H2 H3 H4 H5 H6 BLOCKQUOTE'.split(' '));
function safeExamNode(source) {
  if(source.nodeType===Node.TEXT_NODE) return document.createTextNode(source.textContent);
  if(source.nodeType!==Node.ELEMENT_NODE) return document.createDocumentFragment();
  const el=examElements.has(source.tagName)?document.createElement(source.tagName):document.createDocumentFragment();
  if(source.tagName==='IMG') {
    const src=source.getAttribute('src');
    if(!/^data:image\/(png|jpeg|gif|webp|bmp);base64,[a-z0-9+/=]+$/i.test(src||'')) {
      throw new Error('O Word contém uma imagem em formato incompatível. Use imagens PNG ou JPEG incorporadas.');
    }
    el.src=src;
    el.alt=source.getAttribute('alt')||'';
  }
  if(source.tagName==='TD'||source.tagName==='TH') {
    el.colSpan=source.colSpan;
    el.rowSpan=source.rowSpan;
  }
  for(const child of source.childNodes) el.append(safeExamNode(child));
  return el;
}

function typesetExpressions(node) {
  const walker=document.createTreeWalker(node,NodeFilter.SHOW_TEXT);
  const nodes=[];
  while(walker.nextNode()) nodes.push(walker.currentNode);
  for(const text of nodes) {
    const pattern=/<expr(?:\s+height\s*=\s*["']\d+%["'])?\s*>([\s\S]*?)<\/expr>/gi;
    const result=document.createDocumentFragment();
    let end=0;
    for(const match of text.data.matchAll(pattern)) {
      result.append(text.data.slice(end,match.index));
      const formula=document.createElement('span');
      try {katex.render(match[1].trim(),formula,{throwOnError:true,trust:false,maxExpand:200,maxSize:8,output:'html'});}
      catch {throw new Error('Fórmula inválida: '+match[1].slice(0,80));}
      result.append(formula);
      end=match.index+match[0].length;
    }
    if(end){result.append(text.data.slice(end));text.replaceWith(result);}
  }
}

function removeExamPrefix(node,pattern) {
  const walker=document.createTreeWalker(node,NodeFilter.SHOW_TEXT);
  let remaining=node.textContent.match(pattern)?.[0].length||0;
  while(remaining&&walker.nextNode()) {
    const text=walker.currentNode;
    const count=Math.min(remaining,text.length);
    text.deleteData(0,count);
    remaining-=count;
  }
}
function removeExamSuffix(node,length) {
  const walker=document.createTreeWalker(node,NodeFilter.SHOW_TEXT);
  const texts=[];
  while(walker.nextNode()) texts.push(walker.currentNode);
  for(const text of texts.reverse()) {
    const count=Math.min(length,text.length);
    text.deleteData(text.length-count,count);
    length-=count;
    if(!length) break;
  }
}

function parseTaggedExam(html) {
  const body=new DOMParser().parseFromString(html,'text/html').body;
  const questions=[];
  let question, group, decoration;
  for(const raw of body.children) {
    const text=raw.textContent.trim();
    const marker=text.match(/^\[(?:question|quest[aã]o)(?:\s+(\d+))?\]$/i);
    if(marker) {
      question={number:marker[1]?Number(marker[1]):questions.length+1,blocks:[]};
      questions.push(question);
      group=null;
      decoration=null;
      continue;
    }
    if(!question) continue;
    const alternatives=text.match(/^\[alternatives([12])?\]$/i);
    if(alternatives) {
      if(group) throw new Error('Questão '+question.number+': use apenas um bloco de alternativas.');
      group={columns:Number(alternatives[1]||1),options:[]};
      question.blocks.push(group);
      continue;
    }
    const prefix=group&&text.match(/^[+\-−]/);
    if(!text&&!raw.querySelector('img,table')) continue;
    const el=safeExamNode(raw);
    if(group) {
      if(!prefix) {
        const previous=group.options.at(-1);
        if(!previous) throw new Error('Questão '+question.number+': comece a alternativa com + ou -.');
        typesetExpressions(el);
        previous.nodes.push(el);
        continue;
      }
      removeExamPrefix(el,/^\s*[+\-−]\s*/);
      typesetExpressions(el);
      group.options.push({correct:prefix[0]==='+',nodes:[el]});
      continue;
    }
    const opening=text.match(/^<(title2?|indent|boxed|noindent)\s*\/?\s*>/i);
    if(opening) {
      const type=opening[1].toLowerCase();
      removeExamPrefix(el,/^\s*<[^>]+>\s*/);
      if(type==='noindent') el.classList.add('exam-noindent');
      else {
        decoration=document.createElement('div');
        decoration.className='exam-'+type;
        decoration.dataset.type=type;
        question.blocks.push(decoration);
      }
    }
    const closing=decoration&&el.textContent.match(new RegExp('\\s*</'+decoration.dataset.type+'>\\s*$','i'));
    if(closing) removeExamSuffix(el,closing[0].length);
    typesetExpressions(el);
    if(el.textContent.trim()||el.querySelector('img,table')) {
      if(decoration) decoration.append(el);
      else question.blocks.push(el);
    }
    if(closing) decoration=null;
  }
  if(!questions.length) return null;
  if(questions.length>100) throw new Error('Use até 100 questões por prova.');
  const numbers=new Set();
  for(const question of questions) {
    const options=question.blocks.find(block=>block.options)?.options||[];
    const correct=options.findIndex(option=>option.correct);
    if(!question.number||numbers.has(question.number)) throw new Error('A numeração das questões deve ser positiva e sem repetições.');
    numbers.add(question.number);
    if(options.length<3||options.length>5||options.filter(option=>option.correct).length!==1) {
      throw new Error('Questão '+question.number+': informe de 3 a 5 alternativas e marque exatamente uma com +.');
    }
    if(options.some(option=>!option.nodes.some(node=>node.textContent.trim()||node.querySelector('img')))) {
      throw new Error('Questão '+question.number+': há uma alternativa vazia.');
    }
    question.answer=letters[correct];
  }
  return questions;
}

function examOptions(group) {
  const node=document.createElement('div');
  node.className='exam-options';
  const perColumn=Math.ceil(group.options.length/group.columns);
  for(let col=0;col<group.columns;col++) {
    const column=document.createElement('div');
    group.options.slice(col*perColumn,(col+1)*perColumn).forEach((option,i)=>{
      const row=document.createElement('div');
      row.className='exam-option';
      const label=document.createElement('span');
      label.textContent='('+letters[col*perColumn+i]+')';
      const content=document.createElement('div');
      content.append(...option.nodes.map(el=>el.cloneNode(true)));
      row.append(label,content);
      column.append(row);
    });
    node.append(column);
  }
  return node;
}

async function paginateExam(host,questions,labels) {
  const logo=new Image();
  logo.src=defaultLogo;
  logo.alt='Brasão do CEBM';
  logo.width=48;
  logo.height=49;
  await logo.decode();
  host.replaceChildren();
  const pages=[];
  let page,column,position;
  function nextColumn() {
    if(!page||position===1) {
      page=document.createElement('article');
      page.className='exam-pdf-page';
      const header=document.createElement('header');
      const details=document.createElement('div');
      details.className='exam-pdf-details';
      for(const label of labels.filter(Boolean)) {
        const line=document.createElement('div');
        line.textContent=label;
        details.append(line);
      }
      const name=document.createElement('div');
      name.className='exam-pdf-name';
      name.textContent='Nome:';
      header.append(logo.cloneNode(),details,name);
      const columns=document.createElement('div');
      columns.className='exam-pdf-columns';
      columns.append(document.createElement('div'),document.createElement('div'));
      const footer=document.createElement('footer');
      page.append(header,columns,footer);
      host.append(page);
      pages.push(page);
      position=0;
    } else position++;
    column=page.querySelector('.exam-pdf-columns').children[position];
  }
  nextColumn();
  for(const q of questions) {
    const heading=document.createElement('h3');
    heading.className='exam-question-heading';
    heading.textContent='Questão '+q.number;
    const blocks=q.blocks.map(block=>block.options?examOptions(block):block.cloneNode(true));
    blocks.unshift(heading);
    for(let i=0;i<blocks.length;i++) {
      const block=blocks[i];
      const next=i===0?blocks[1]:null;
      const hadContent=column.childElementCount>0;
      column.append(block);
      if(next) column.append(next);
      await Promise.all([...block.querySelectorAll('img'),...(next?.querySelectorAll('img')||[])].map(img=>img.decode()));
      await document.fonts.ready;
      if(column.scrollHeight>column.clientHeight+1&&hadContent) {
        block.remove();
        next?.remove();
        nextColumn();
        column.append(block);
        if(next) column.append(next);
      }
      if(column.scrollHeight>column.clientHeight+1) {
        throw new Error('Um bloco da questão '+q.number+' excede a altura da coluna. Divida o conteúdo ou reduza a imagem.');
      }
      if(next) i++;
    }
  }
  pages.forEach((p,i)=>{
    p.querySelector('footer').textContent=(i+1===pages.length?'Fim da prova':'Continua na próxima página')+' · '+(i+1)+' / '+pages.length;
  });
  return pages;
}

async function formattedExamPDF(pages) {
  const {jsPDF}=window.jspdf;
  const pdf=new jsPDF({format:'a4',unit:'mm',compress:true});
  for(const [i,page] of pages.entries()) {
    const image=await html2canvas(page,{scale:2,backgroundColor:'#ffffff',logging:false,windowWidth:1100,windowHeight:1300});
    if(i) pdf.addPage();
    pdf.addImage(image.toDataURL('image/png'),'PNG',0,0,210,297,undefined,'FAST');
  }
  return pdf.output('blob');
}

function shuffledExamItems(items) {
  const shuffled=[...items];
  for(let i=shuffled.length-1;i>0;i--) {
    const j=Math.floor(Math.random()*(i+1));
    [shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]];
  }
  return shuffled;
}

function plainExamQuestion(question,number,shuffleAlternatives) {
  const block=document.createElement('div');
  block.className='exam-plain';
  block.textContent=question.text;
  if(!shuffleAlternatives) return {number,answer:question.answer,blocks:[block]};

  const marker=/^[ \t]*(?:\(([A-E])\)|([A-E])[.)])[ \t]+/gim;
  const starts=[...question.text.matchAll(marker)];
  const labels=starts.map(entry=>(entry[1]||entry[2]).toUpperCase());
  if(starts.length<3||labels.some((label,i)=>label!==letters[i])||!labels.includes(question.answer)) {
    throw new Error('Questão '+number+': para embaralhar, use alternativas A), B), C)… com “Resposta: A”, ou use [alternatives] com + e -.');
  }
  block.textContent=question.text.slice(0,starts[0].index).trimEnd();
  const options=starts.map((entry,i)=>{
    const node=document.createElement('div');
    node.className='exam-plain';
    node.textContent=question.text.slice(entry.index+entry[0].length,starts[i+1]?.index).trim();
    return {correct:labels[i]===question.answer,nodes:[node]};
  });
  return {number,answer:question.answer,blocks:[block,{columns:1,options}]};
}

function arrangeExam(questions,shuffleQuestions,shuffleAlternatives,previous) {
  const originals=new Map(questions.map(q=>[q,q.blocks.find(block=>block.options)]));
  const order=shuffleQuestions?shuffledExamItems(questions):[...questions];
  const options=new Map();
  if(shuffleAlternatives) {
    for(const [q,group] of originals) options.set(q,shuffledExamItems(group.options));
  }
  const signature=()=>JSON.stringify(order.map(q=>[
    q.number,options.get(q)?.map(option=>originals.get(q).options.indexOf(option))
  ]));
  if(signature()===previous) {
    if(shuffleQuestions&&order.length>1) [order[0],order[1]]=[order[1],order[0]];
    else if(shuffleAlternatives) {
      const first=options.get(order[0]);
      [first[0],first[1]]=[first[1],first[0]];
    }
  }
  return {
    signature:signature(),
    questions:order.map((q,i)=>{
      const number=shuffleQuestions?i+1:q.number;
      if(!shuffleAlternatives) return {...q,number};
      const reordered=options.get(q);
      return {
        number,
        answer:letters[reordered.findIndex(option=>option.correct)],
        blocks:q.blocks.map(block=>block===originals.get(q)?{...block,options:reordered}:block)
      };
    })
  };
}

function formattedExamKey(questions,details) {
  const metadata=Object.entries(details).filter(([,value])=>value)
    .map(([field,value])=>'# '+field+': '+value);
  const answers=questions.map(q=>q.number+'. '+q.answer);
  return [...metadata,...answers].join('\n')+'\n';
}

function examFileLabel(value) {
  const cleaned=value.replace(/[<>:"/\\|?*\p{Cc}]/gu,' ').replace(/\s+/g,' ').replace(/^[. ]+|[. ]+$/g,'');
  const bytes=new TextEncoder().encode(cleaned);
  return new TextDecoder().decode(bytes.subarray(0,100))
    .replace(/\uFFFD$/,'').replace(/[. ]+$/g,'');
}

async function exportExamZIP(pdf,questions,name,details) {
  const zip=new JSZip();
  zip.file('Prova - '+name+'.pdf',pdf);
  zip.file('Gabarito - '+name+'.txt',formattedExamKey(questions,details));
  save('Prova - '+name+'.zip',await zip.generateAsync({type:'blob',compression:'DEFLATE'}),'application/zip');
}

function showWordFormatter() {
  $('view').innerHTML='<div class="layout"><form id="word-exam" class="panel stack">'+
    '<h2>Dados da avaliação</h2>'+
    '<label>Título da prova<input id="word-title" maxlength="100" value="Avaliação"></label>'+
    '<div class="fields"><label>Professor(a)<input id="word-teacher" maxlength="120" autocomplete="name"></label>'+
    '<label>Turma ou curso<input id="word-class" maxlength="100"></label></div>'+
    '<div class="fields"><label>Disciplina<input id="word-subject" maxlength="100"></label>'+
    '<label>Data de aplicação<input id="word-date" type="date"></label></div>'+
    '<label>Arquivo da prova (.txt ou .docx)<input id="word-file" type="file" accept=".txt,.docx" required></label>'+
    '<details><summary>Como preparar o arquivo</summary><p>Inicie cada questão com <code>[question 1]</code> em uma linha própria. Antes das alternativas, use <code>[alternatives]</code> ou <code>[alternatives2]</code> para duas colunas. Inicie cada alternativa com <code>-</code> e marque a correta com <code>+</code>.</p></details>'+
    '<label class="check"><input id="word-shuffle-questions" type="checkbox"> Embaralhar questões</label>'+
    '<label class="check"><input id="word-shuffle-options" type="checkbox"> Embaralhar alternativas</label>'+
    '<p class="hint">Cada versão com respostas marcadas inclui a prova e o gabarito no mesmo ZIP.</p>'+
    '<button id="word-submit" class="primary">Gerar prova e gabarito</button><button id="word-pdf" type="button" hidden>Baixar só o PDF</button><p id="word-status" role="status"></p></form>'+
    '<section class="panel"><h2>Prévia da prova</h2><div class="exam-preview"><div id="word-preview"><p class="hint">Envie um TXT ou Word para visualizar a prova formatada.</p></div></div></section></div>';
  const form=$('word-exam');
  const button=$('word-submit');
  const status=$('word-status');
  const preview=$('word-preview');
  const fileInput=$('word-file');
  const pdfButton=$('word-pdf');
  const shuffleQuestionsInput=$('word-shuffle-questions');
  const shuffleOptionsInput=$('word-shuffle-options');
  const orders=new Map();
  let version=0;
  fileInput.onchange=()=>{
    pdfButton.hidden=true;
    pdfButton.onclick=null;
    orders.clear();
  };
  form.onsubmit=async event=>{
    event.preventDefault();
    const file=fileInput.files[0];
    if(!file) return;
    const title=$('word-title').value.trim()||'Avaliação';
    const date=$('word-date').value.split('-').reverse().join('/');
    const details={
      'Prova':title,
      'Professor(a)':$('word-teacher').value.trim(),
      'Turma':$('word-class').value.trim(),
      'Disciplina':$('word-subject').value.trim(),
      'Data de aplicação':date
    };
    const shuffleQuestions=shuffleQuestionsInput.checked;
    const shuffleAlternatives=shuffleOptionsInput.checked;
    const mode=JSON.stringify([shuffleQuestions,shuffleAlternatives]);
    const shuffled=shuffleQuestions||shuffleAlternatives;
    button.disabled=true;
    fileInput.disabled=true;
    pdfButton.hidden=true;
    pdfButton.onclick=null;
    status.className='hint';
    status.textContent='Lendo o documento…';
    try {
      const isText=/\.txt$/i.test(file.name);
      if(!isText&&!/\.docx$/i.test(file.name)) throw new Error('Envie um arquivo .txt ou .docx.');
      const dependencies=[loadExamStyles(),...examDependencies.map(name=>library('vendor/exam/'+name+'.js'))];
      if(!isText) dependencies.push(library('mammoth.js'));
      await Promise.all(dependencies);
      let input, source, html;
      if(isText) {
        const bytes=await file.arrayBuffer();
        try {source=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}
        catch {source=new TextDecoder('windows-1252').decode(bytes);}
        html=source.split(/\r\n|\r|\n/).map(line=>'<p>'+esc(line)+'</p>').join('');
      } else {
        input={arrayBuffer:await file.arrayBuffer()};
        html=(await mammoth.convertToHtml(input)).value;
      }
      let questions=parseTaggedExam(html);
      if(!questions) {
        source??=(await mammoth.extractRawText(input)).value;
        questions=parseExam(source).map((q,i)=>plainExamQuestion(q,i+1,shuffleAlternatives));
        if(!questions.length||questions.length>100||(!isText&&questions.some(q=>!q.answer))) throw new Error('Use [question] e [alternatives] ou numere as questões. Para gerar um gabarito, indique cada resposta com “Resposta: A”.');
      }
      const arranged=arrangeExam(questions,shuffleQuestions,shuffleAlternatives,orders.get(mode));
      questions=arranged.questions.map((question,index)=>({...question,number:index+1}));
      if(!form.isConnected) return;
      const hasKey=questions.every(q=>q.answer);
      status.textContent=hasKey?'Gerando a prova e o gabarito…':'Gerando a prova em PDF…';
      const nextVersion=version+1;
      if(shuffled) details['Versão']=String(nextVersion);
      const labels=[title,...Object.entries(details).slice(1)
        .filter(([,value])=>value).map(([field,value])=>field+': '+value)];
      const pages=await paginateExam(preview,questions,labels);
      if(!form.isConnected) return;
      const pdf=await formattedExamPDF(pages);
      if(!form.isConnected) return;
      const suffix=shuffled?' - versão '+nextVersion:'';
      const name=[examFileLabel(title)||'Avaliação',examFileLabel(details['Turma'])].filter(Boolean).join(' - ')+suffix;
      const pdfName='Prova - '+name+'.pdf';
      if(hasKey) {
        await library('vendor/exam/jszip.js');
        if(!form.isConnected) return;
        await exportExamZIP(pdf,questions,name,details);
        pdfButton.onclick=()=>save(pdfName,pdf,'application/pdf');
        pdfButton.hidden=false;
      } else save(pdfName,pdf,'application/pdf');
      if(shuffled) {
        version=nextVersion;
        orders.set(mode,arranged.signature);
      }
      status.textContent=(hasKey?'ZIP com prova e gabarito':'PDF')+' gerado com '+questions.length+' questão(ões).'+
        (shuffled?' Versão '+version+'.':'')+
        (hasKey?'':' Para incluir o gabarito, indique a resposta correta de cada questão no arquivo.');
    } catch(error) {
      preview.replaceChildren();
      status.className='error';
      status.textContent=error.message;
    } finally {button.disabled=false;fileInput.disabled=false;}
  };
}
