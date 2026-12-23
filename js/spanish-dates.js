// Calendario en español de Chile para todos los campos date/datetime-local.
// Conserva el input original y su valor ISO para formularios y Supabase.
const selector = 'input[type="date"],input[type="datetime-local"]';
const monthNames = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
const dayNames = ['Lu','Ma','Mi','Ju','Vi','Sá','Do'];
const pad = n => String(n).padStart(2,'0');
const iso = (y,m,d) => String(y).padStart(4,'0')+'-'+pad(m+1)+'-'+pad(d);
export const chileToday = (date = new Date()) => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('es-CL',{timeZone:'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date).map(p=>[p.type,p.value]));
  return parts.year+'-'+parts.month+'-'+parts.day;
};
export function spanishDateLabel(value) {
  if (!value) return '';
  const [day,time] = String(value).split('T');
  const [y,m,d] = day.split('-');
  return [d,m,y].join('/') + (time ? ' · '+time.slice(0,5) : '');
}
const nativeValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value');
const enhanced = new WeakMap();
let active = null, dialog = null, selected = '', viewYear = 0, viewMonth = 0;
function localTime() { const d=new Date(); return pad(d.getHours())+':'+pad(d.getMinutes()); }
function button(label, action, className='') {
  const b=document.createElement('button'); b.type='button'; b.textContent=label; b.className=className; b.addEventListener('click',action); return b;
}
function el(tag, cls, text) { const n=document.createElement(tag); if(cls)n.className=cls; if(text!=null)n.textContent=text; return n; }
function dayAllowed(day) {
  if (!active) return false;
  return (!active.min || day>=active.min.slice(0,10)) && (!active.max || day<=active.max.slice(0,10));
}
function refresh(input) {
  const b=enhanced.get(input); if(!b)return;
  const text=b.querySelector('.tf-date-value');
  text.textContent=spanishDateLabel(input.value) || (input.type==='datetime-local'?'Seleccionar fecha y hora':'Seleccionar fecha');
  b.classList.toggle('tf-date-empty',!input.value);
  b.disabled=input.disabled||input.readOnly;
  b.hidden=input.hidden;
  b.setAttribute('aria-label', (input.getAttribute('aria-label')||input.closest('label')?.childNodes[0]?.textContent?.trim()||'Fecha')+': '+text.textContent);
}
function makeDialog() {
  if(dialog)return dialog;
  dialog=el('dialog','tf-calendar-dialog'); dialog.id='tfSpanishCalendar'; dialog.lang='es-CL'; dialog.dataset.keepOpen='true'; dialog.setAttribute('aria-label','Seleccionar fecha');
  dialog.addEventListener('close',()=>{ const b=active && enhanced.get(active); active=null; if(b?.isConnected&&!b.disabled)b.focus(); });
  dialog.addEventListener('click',ev=>{if(ev.target===dialog){const r=dialog.getBoundingClientRect();if(ev.clientX<r.left||ev.clientX>r.right||ev.clientY<r.top||ev.clientY>r.bottom)dialog.close();}});
  document.body.append(dialog);
  return dialog;
}
function commit(value) {
  if(!active || !active.isConnected || active.disabled || active.readOnly) { dialog.close(); return; }
  const input=active;
  if(value) {
    if((input.min && value<input.min)||(input.max&&value>input.max)){dialog.querySelector('.tf-calendar-error').textContent='La fecha u hora está fuera del rango permitido.';return;}
  }
  const previous=input.value;
  input.value=value;
  if(!input.validity.valid && value) {input.value=previous;dialog.querySelector('.tf-calendar-error').textContent='Selecciona una fecha y hora válidas.';return;}
  dialog.close();
  input.dispatchEvent(new Event('input',{bubbles:true}));
  input.dispatchEvent(new Event('change',{bubbles:true}));
}
function draw() {
  if(!active)return;
  const dt=active.type==='datetime-local';
  const oldHour=dialog.querySelector('#tfCalendarHour')?.value || active.value.split('T')[1]?.slice(0,2) || localTime().slice(0,2);
  const oldMinute=dialog.querySelector('#tfCalendarMinute')?.value || active.value.split('T')[1]?.slice(3,5) || localTime().slice(3,5);
  dialog.replaceChildren();
  const panel=el('div','tf-calendar-panel');
  const title=el('h3','','Seleccionar '+(dt?'fecha y hora':'fecha')); panel.append(title);
  const nav=el('div','tf-calendar-nav');
  const prev=button('‹',()=>move(-1),'tf-cal-nav-btn');prev.setAttribute('aria-label','Mes anterior');
  const next=button('›',()=>move(1),'tf-cal-nav-btn');next.setAttribute('aria-label','Mes siguiente');
  const month=el('select','tf-cal-month');month.setAttribute('aria-label','Mes');
  monthNames.forEach((n,i)=>{const o=el('option','',n);o.value=String(i);month.append(o);});month.value=String(viewMonth);
  month.addEventListener('change',()=>{viewMonth=Number(month.value);draw();});
  const year=el('input','tf-cal-year');year.type='number';year.min='1';year.max='9999';year.value=String(viewYear);year.setAttribute('aria-label','Año');
  year.addEventListener('change',()=>{const n=Number(year.value);if(Number.isInteger(n)&&n>=1&&n<=9999){viewYear=n;draw();}else year.value=String(viewYear);});
  nav.append(prev,month,year,next);panel.append(nav);
  const grid=el('div','tf-calendar-grid');
  dayNames.forEach(n=>grid.append(el('span','tf-cal-weekday',n)));
  const first=new Date(0);first.setUTCFullYear(viewYear,viewMonth,1);first.setUTCHours(12,0,0,0);
  const last=new Date(first);last.setUTCMonth(viewMonth+1,0);
  const offset=(first.getUTCDay()+6)%7;
  for(let i=0;i<offset;i++)grid.append(el('span','tf-cal-blank'));
  const today=chileToday();
  for(let day=1;day<=last.getUTCDate();day++){
    const value=iso(viewYear,viewMonth,day);
    const b=button(String(day),()=>{selected=value;if(dt)draw();else commit(value);},'tf-cal-day');
    b.disabled=!dayAllowed(value);b.dataset.date=value;
    b.setAttribute('aria-label',day+' de '+monthNames[viewMonth]+' de '+viewYear);
    b.setAttribute('aria-pressed',String(selected===value));
    if(selected===value)b.classList.add('selected');
    if(today===value)b.classList.add('today');
    grid.append(b);
  }
  panel.append(grid);
  if(dt){
    const time=el('div','tf-cal-time');time.append(el('span','','Hora (24 h)'));
    const hour=el('select','');hour.id='tfCalendarHour';hour.setAttribute('aria-label','Hora');
    const minute=el('select','');minute.id='tfCalendarMinute';minute.setAttribute('aria-label','Minutos');
    for(let i=0;i<24;i++){const o=el('option','',pad(i));o.value=pad(i);hour.append(o);}
    for(let i=0;i<60;i++){const o=el('option','',pad(i));o.value=pad(i);minute.append(o);}
    hour.value=oldHour;minute.value=oldMinute;time.append(hour,el('span','',':'),minute);panel.append(time);
  }
  const error=el('p','tf-calendar-error');error.setAttribute('role','alert');panel.append(error);
  const actions=el('div','tf-calendar-actions');
  const todayButton=button('Hoy',()=>{selected=today;const [y,m]=today.split('-').map(Number);viewYear=y;viewMonth=m-1;if(dt)draw();else commit(today);});todayButton.disabled=!dayAllowed(today);
  actions.append(todayButton);
  if(!active.required)actions.append(button('Limpiar',()=>commit('')));
  actions.append(button('Cancelar',()=>dialog.close()));
  if(dt)actions.append(button('Aceptar',()=>{if(!selected||!dayAllowed(selected)){error.textContent='Selecciona una fecha válida.';return;}commit(selected+'T'+dialog.querySelector('#tfCalendarHour').value+':'+dialog.querySelector('#tfCalendarMinute').value);},'primary-btn'));
  panel.append(actions);dialog.append(panel);
}
function move(delta) {
  let m=viewMonth+delta,y=viewYear;
  if(m<0){m=11;y--;}if(m>11){m=0;y++;}
  if(y<1||y>9999)return;
  viewYear=y;viewMonth=m;draw();
}
function open(input) {
  if(input.disabled||input.readOnly||!input.isConnected)return;
  makeDialog();if(dialog.open)return;
  active=input;selected=input.value.slice(0,10)||chileToday();
  if(input.max&&selected>input.max.slice(0,10))selected=input.max.slice(0,10);
  if(input.min&&selected<input.min.slice(0,10))selected=input.min.slice(0,10);
  const [y,m]=selected.split('-').map(Number);viewYear=y;viewMonth=m-1;
  dialog.replaceChildren();draw();dialog.showModal();
  (dialog.querySelector('.tf-cal-day.selected:not(:disabled)')||dialog.querySelector('.tf-cal-day:not(:disabled)')||dialog.querySelector('button'))?.focus();
}
function enhance(input) {
  if(enhanced.has(input)||!input.parentNode)return;
  const b=button('',()=>open(input),'tf-date-trigger');
  b.append(el('span','tf-date-value'),el('span','tf-date-icon','▦'));
  b.setAttribute('aria-haspopup','dialog');
  b.dataset.dateFor=input.id||'';
  enhanced.set(input,b);
  input.classList.add('tf-date-native');input.tabIndex=-1;input.lang='es-CL';
  input.insertAdjacentElement('afterend',b);
  // Sigue siendo un input nativo: mantiene validación, form.reset(), min/max y valores ISO.
  // Interceptamos solo las asignaciones a esta instancia para reflejar cambios del CRM.
  if(nativeValue?.get&&nativeValue?.set)Object.defineProperty(input,'value',{configurable:true,get(){return nativeValue.get.call(this);},set(v){nativeValue.set.call(this,v);refresh(this);}});
  input.addEventListener('input',()=>refresh(input));
  input.addEventListener('change',()=>refresh(input));
  input.addEventListener('focus',()=>{if(!input.disabled)b.focus();});
  input.addEventListener('invalid',ev=>{ev.preventDefault();if(!input.disabled){b.focus();b.setAttribute('aria-invalid','true');b.title='Selecciona una fecha válida.';}});
  b.addEventListener('click',()=>{b.removeAttribute('aria-invalid');b.removeAttribute('title');});
  // El botón "Otra fecha" del formulario de actividades usa showPicker().
  Object.defineProperty(input,'showPicker',{configurable:true,value:()=>open(input)});
  refresh(input);
}
function scan(root) { if(root.nodeType!==1&&root.nodeType!==9)return; if(root.matches?.(selector))enhance(root);root.querySelectorAll?.(selector).forEach(enhance); }
export function initSpanishDates() {
  if(document.documentElement.dataset.spanishDates==='1')return;
  document.documentElement.dataset.spanishDates='1';document.documentElement.lang='es-CL';
  const style=el('style');style.id='tfSpanishDateStyles';style.textContent=
  '.tf-date-native{position:absolute!important;opacity:0!important;width:1px!important;height:1px!important;min-height:0!important;padding:0!important;margin:0!important;pointer-events:none!important;clip-path:inset(50%)!important}'+
  '.tf-date-trigger{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;min-height:39px;border:1px solid var(--border,#d7dfeb);border-radius:9px;padding:8px 11px;background:var(--surface-2,#f4f6fa);color:var(--text,#172033);font:inherit;text-align:left;cursor:pointer}.tf-date-trigger[hidden]{display:none}.tf-date-trigger:disabled{opacity:.55;cursor:default}.tf-date-empty{color:#64748b}.tf-date-icon{font-size:18px;color:inherit}.tf-date-trigger[aria-invalid=true]{border-color:#b91c1c}'+
  '.tf-calendar-dialog{width:min(350px,calc(100vw - 28px));max-height:calc(100dvh - 28px);margin:auto;padding:0;border:1px solid #d7dfeb;border-radius:15px;background:#fff;color:#172033;box-shadow:0 18px 70px #17203344;overflow:auto}.tf-calendar-dialog::backdrop{background:#17203366}.tf-calendar-panel{padding:16px;display:grid;gap:12px}.tf-calendar-panel h3{margin:0;font-size:17px}.tf-calendar-nav{display:grid;grid-template-columns:32px minmax(0,1fr) 74px 32px;gap:5px;align-items:center}.tf-calendar-panel select,.tf-cal-year{width:100%;min-width:0;padding:6px;border:1px solid #d7dfeb;border-radius:7px;background:#fff;color:#172033;font:inherit}.tf-cal-month{text-transform:capitalize}.tf-calendar-panel button{border:1px solid transparent;border-radius:7px;padding:7px;background:#f1f5f9;color:#172033;font:inherit;cursor:pointer}.tf-calendar-panel button:disabled{opacity:.3;cursor:default}.tf-calendar-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:3px;text-align:center}.tf-cal-weekday{font-size:11px;font-weight:600;color:#64748b;padding:4px 0}.tf-calendar-grid .tf-cal-day{min-height:34px;padding:4px;background:#fff}.tf-calendar-grid .tf-cal-day.today{border-color:#1d71b8}.tf-calendar-grid .tf-cal-day.selected,.tf-calendar-panel .primary-btn{background:#1d71b8;color:#fff}.tf-cal-day:focus-visible,.tf-date-trigger:focus-visible{outline:2px solid #1d71b8;outline-offset:2px}.tf-cal-time{display:grid;grid-template-columns:1fr 63px 8px 63px;gap:5px;align-items:center;font-size:13px}.tf-calendar-actions{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:5px}.tf-calendar-actions button{font-size:12px}.tf-calendar-error{font-size:12px;color:#b91c1c;margin:0}.tf-calendar-error:empty{display:none}';
  document.head.append(style);
  scan(document);
  new MutationObserver(records=>{
    for(const r of records){
      if(r.type==='childList')r.addedNodes.forEach(scan);
      else if(r.target.matches?.(selector)){enhance(r.target);refresh(r.target);}
    }
    if(active&&!active.isConnected&&dialog?.open)dialog.close();
  }).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['value','type','disabled','readonly','hidden','min','max','required']});
  document.addEventListener('reset',ev=>queueMicrotask(()=>ev.target.querySelectorAll(selector).forEach(refresh)),true);
}
