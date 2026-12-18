class WidgetServerHealth extends CWidget {
    processUpdateResponse(response) {
        const old = this._body?.querySelector('.sh80-root');
        const scroll = old?.scrollTop || 0;
        const open = Array.from(old?.querySelectorAll('details[open]') || [], d=>d.dataset.section);
        const filter = old?.querySelector('input');
        const focus = filter && document.activeElement === filter;
        super.processUpdateResponse(response);
        const root = this._body.querySelector('.sh80-root');
        if (!root || !response.hardware) return;
        WidgetServerHealth.draw(root, response.hardware);
        for (const section of root.querySelectorAll('details')) section.open = open.includes(section.dataset.section);
        const next = root.querySelector('input');
        if (next && filter) {
            next.value = filter.value;
            next.dispatchEvent(new Event('input'));
            if (focus) next.focus({preventScroll:true});
        }
        root.scrollTop = scroll;
    }

    static classify(s, now) {
        const clean = x=>String(x || '').replace(/([a-z])([A-Z])/g,'$1 $2')
            .toLowerCase().replace(/[_./,:()[\]-]+/g,' ').replace(/\s+/g,' ').trim();
        const id = clean(s.id), tag = clean(s.tag), n = id+' '+clean(s.name)+' '+tag;
        const hint=String(s.name||'').match(/,\s*(watts?|volts?|rpm|degrees? [cfk]|°[cf]|%|[vw])\s*$/i);
        const u = clean(s.unit || hint?.[1]).replace(/^!/,'');
        const raw = String(s.v ?? '').trim();
        const numeric = /^[-+]?\d+(?:[.,]\d+)?(?:e[+-]?\d+)?$/i.test(raw);
        const age = now-s.t;
        const reason = s.unsupported ? 'Не поддерживается' : !s.t ? 'Нет истории' :
            !raw || /^(?:na|n\/a|null|unknown|unavailable)$/i.test(raw) ? 'Нет показаний' :
            age > (['cpuutil','ramutil','fsutil'].includes(s.role) ? 900 : s.numeric ? 4500 : 93600) ? 'Устарело' : '';
        const value = !reason && numeric ? Number(raw.replace(',','.')) : null;
        const cpu = /\b(?:cpu|proc(?:essor)?|p[0-9]+|процессор)\s*\d*\b/.test(n);
        const mem = /dimm|memory|памят|\b(?:ram|mem)\d*\b/.test(n);
        const raid = /raid|megaraid|\bhba|sas controller|perc\b/.test(n);
        const psu = /power supply|power supplies|pwr supply|\bps(?:u)?\s*\d*\b|блок питан/.test(n);
        const disk = /drive slot|drive bay|disk|nvme|hdd|ssd|диск|\bdrive\s*\d/.test(n);
        const fan = /fan|cooling device|вентилятор/.test(n) || /rpm|об\/мин/i.test(s.unit);
        const isTemp = /^(?:°?[cfk]|degrees? [cfk]|celsius|degc|°с|градус.*)$/.test(u)
            || /temp|термо|температур|ambient|inlet|exhaust/.test(n);
        const watts = /^(w|watt[s]?|вт)$/.test(u) || /\b(?:total power|system power|power consumption|pwr consumption)\b/.test(n);
        const idx = id.match(/(?:cpu|proc(?:essor)?|p|fan|psu?|slot|hdd|disk|bay|drive|nvme|ssd|supply|вентилятор)\s*0*(\d+)/)?.[1]
            ?? id.match(/\d+/)?.[0] ?? '';
        const suffix = idx ? ' '+idx : '';
        let group = 'other', label = s.id.replace(/_/g,' ');
        if (/caterr/.test(id)) {group='state';label='Критическая ошибка процессора';}
        else if (/tmargin|t margin|margin|headroom|distance to/.test(n)) {group='thermal';label='Запас до перегрева · '+label;}
        else if (isTemp && s.numeric && !/volt|^v$|^a$|rpm|watt|^w$/.test(u)) {
            if (mem) {group='memory'; label='Память · '+label.replace(/temp(erature)?/ig,'').trim();}
            else if (/bbu|battery|батар/.test(n)) {group='thermal';label='Батарея контроллера'+suffix;}
            else if (disk) {group='thermal';label='Накопитель · '+label;}
            else if (raid) {group='raidtemp';label='Контроллер RAID / HBA'+suffix;}
            else if (psu) group='thermal';
            else if (/vrm?[\d ]|vreg|regulator|mosfet|socket board/.test(n)) group='thermal';
            else if (cpu) {group='cpu';label='Процессор'+suffix;}
            else if (/inlet|intake|вход/.test(n)) {group='inlet';label='Воздух на входе';}
            else if (/outlet|exhaust|выход/.test(n)) {group='outlet';label='Воздух на выходе';}
            else group='temp';
        }
        else if (fan && s.numeric && !watts && !/status|present|presence|fault|redundancy/.test(n)) {
            group='fan';
            label=(psu?'Вентилятор БП':/in\s*fan/.test(id)?'Вход':/out\s*fan/.test(id)?'Выход':'Вентилятор')+suffix;
            if (/fan\s*\d+\s*[ab]\b/.test(id)) label+=id.match(/fan\s*\d+\s*([ab])\b/)[1].toUpperCase();
        }
        else if (watts && s.numeric) {
            if (psu) {group='psu';label='Блок питания'+suffix+(/pout|output|p out/.test(id)?' · выход':' · вход');}
            else if (/system|sys |total system|chassis|server|power meter|power consumption|pwr consumption|total pwr|power reading/.test(n) && !/cpu|fan|memory|hdd/.test(id)) {
                group='power';label='Потребление сервера';
            }
        }
        else if (psu && (/vin|v in|input volt|vout|v out|output volt/.test(n)||u==='v')) {
            group='psu';label='Блок питания'+suffix+(/out/.test(id)?' · выход':' · вход');
        }
        else if (disk && !/virtual drive|virtual disk|logical drive|array|volume|массив/.test(n) && !/power|watt|voltage|backplane/.test(id)) {group='disk';label='Отсек'+suffix;}
        else if ((raid && /array|volume|virtual drive|virtual disk|logical drive|массив|\bvd\s*\d+/.test(n)) || /^(?:(?:virtual|logical) (?:disk|drive)|vd)\s*\d+\s*(?:status|state|health)?$/.test(id)) {group='raid';label='Массив · '+label;}
        else if (psu && !fan) {group='state';label='Блок питания'+suffix;}
        else if (mem && /status|presence|error|ecc|состояние/.test(n) && !/cpu\s*\d+\s*[a-h]\d/.test(id)) {
            group='state';label=cpu?'Память процессора'+suffix:'Память · '+label;
        }
        else if (cpu && /status|presence|processor|состояние/.test(n) && !/dimm|mem|cpu\s*\d+\s*[a-h]\d/.test(id)) {
            group='state';label='Процессор'+suffix;
        }
        else if (/power state|pwr state/.test(id)) {group='state';label='Питание сервера';}
        if (/^cpu cups$/.test(id)) {group='cups';label='Активность CPU · CUPS';}
        if (/^memory cups$/.test(id)) {group='bandwidth';label='Канал памяти · CUPS';}
        if (s.numeric && u==='%' && /(?:usage|utilization|busy|загрузка)/.test(id) && cpu && !mem) {
            group='cpuutil'; label='Загрузка процессора'+suffix;
        }
        if (s.numeric && u==='%' && mem && /(?:memory used|ram used|used memory|занято памяти)/.test(id)) {
            group='ramutil';label='Занято памяти';
        }
        if (/^(?:psu|ps)\s*\d+\s*(?:pin|pout|p in|p out|vin|vout|v in|v out)$/.test(id)) {
            group='psu';
            label='БП'+suffix+' · '+(/p\s*(?:in|out)$/.test(id)?'мощность':'напряжение')+(/out$/.test(id)?' на выходе':' на входе');
        }
        if (/^psu inlet temp$/.test(id)) { group='inlet';label='Воздух на входе БП'; }
        if (/^mb inlet temp$/.test(id)) label='Воздух у системной платы';
        if (s.role) {
            group=s.role;
            label=({fsutil:'Том '+s.id,cpuutil:'Загрузка процессора',ramutil:'Занято памяти',raid:'Состояние RAID',
                cpu:'Процессор'+suffix,memory:'Память'+suffix,power:'Потребление сервера',
                inlet:'Воздух на входе',outlet:'Воздух на выходе',disk:'Отсек'+suffix})[group] || label;
        }
        const degree=/^(?:°?f|degrees? f|fahrenheit)$/.test(u)?'°F':/^(?:k|degrees? k|kelvin)$/.test(u)?'K':'°C';
        const temp = ['cpu','memory','raidtemp','inlet','outlet','temp','thermal'].includes(group) && (isTemp || s.role) && !/margin/.test(id);
        const units = !u && group==='power'?'Вт':!u && /^psu\s*\d+\s*p\s*(in|out)$/.test(id)?'Вт':
            !u && /^psu\s*\d+\s*v\s*(in|out)$/.test(id)?'В':temp ? degree : /^(w|watts?|вт)$/.test(u)?'Вт':/^(v|volts?)$/.test(u)?'В':
            /rpm/.test(u)?'об/мин':/util$/.test(group)?'%':s.unit;
        const c = value === null ? null : degree==='°F'?(value-32)*5/9:degree==='K'?value-273.15:value;
        let tone='plain', text=reason || raw;
        if (!reason) {
            if (/^(?:no faults? (?:detected|present)|no errors?|ok|normal)$/i.test(raw)) text='В норме';
            else if (/rebuild (?:in progress|started)|^rbld$/i.test(raw) && !/fail|fault|abort/i.test(raw)) {text='Восстановление';tone='warn';}
            else if (/predictive failure|failure predicted/i.test(raw)) {text='Прогноз отказа';tone='warn';}
            else if (/fault|fail|critical|power lost|input lost|uncorrectable|degraded|ошиб|отказ|сбой/i.test(raw)) {
                tone='bad';text=/degraded/i.test(raw)?'Деградация':/input lost|power lost/i.test(raw)?'Потеря питания':'Ошибка · '+raw;
            }
            else if (/^(?:not present|absent|drive absent|device absent|presence not detected|не установлен)$/i.test(raw)) {
                tone='empty'; text=group==='disk'?'Пусто':'Отсутствует';
            }
            else if (/^(?:(?:drive|device|processor|memory|power supply|entity|unit) )?(?:present|presence(?: detected)?|installed)$/i.test(raw)) {
                tone='present';text=group==='disk'?'Установлен':mem?'Обнаружена':'Обнаружен';
            }
            else if (s.numeric && value!==null) text=Number(value.toFixed(2)).toLocaleString('ru-RU')+(units?' '+units:'');
        }
        return {...s,group,label,idx,reason,tone,text,value,c,age};
    }

    static draw(root,data) {
        root.replaceChildren();
        const add=(parent,cls,text,tag='div')=>{
            const node=document.createElement(tag);
            node.className='sh80-'+cls;
            if (text!==undefined) node.textContent=text;
            parent.append(node);
            return node;
        };
        if (data.error) return add(root,'note',data.error);
        const sensors=data.metrics.map(s=>this.classify(s,data.now))
            .sort((a,b)=>a.id.localeCompare(b.id,'ru',{numeric:true}));
        const list=(...groups)=>sensors.filter(s=>groups.includes(s.group));
        const stamp=s=>s.t?new Date(s.t*1000).toLocaleString('ru-RU'):'Нет истории';
        const tip=s=>[s.id,s.key,s.tag,s.v,stamp(s),s.reason].filter(Boolean).join('\n');
        const head=add(root,'head');
        add(head,'host',data.host);
        add(head,'note',sensors.length+' показателей');
        if (data.total) {
            const issues=add(root,'section',undefined,'details');
            issues.dataset.section='events';
            const sum=add(issues,'heading','Проблемы узла · '+data.total,'summary');
            sum.dataset.tone=+data.events[0].severity>=4?'bad':'warn';
            for(const p of data.events) add(issues,'entry',p.name).dataset.tone=+p.severity>=4?'bad':'plain';
        }
        if (!sensors.length && !data.inventory) return add(root,'note','Нет элементов IPMI. Проверьте обнаружение датчиков в разделе «Последние данные».');
        if (!data.inventory && !sensors.some(s=>!s.reason && !s.group.endsWith('util'))) add(root,'note','Нет актуальных показаний оборудования').dataset.tone='warn';
        const gauges=add(root,'gauges');
        const dial=(s,title)=>{
            if (!s) return;
            const tile=add(gauges,'tile');
            tile.title=tip(s);
            add(tile,'caption',title);
            const percent=['cpuutil','ramutil','fsutil','cups','bandwidth'].includes(s.group);
            const val=percent?s.value:s.c;
            if (val===null || !Number.isFinite(val) || (percent && (val<0 || val>100)))
                return add(tile,'missing',s.reason || 'Нет данных');
            const gauge=add(tile,'dial');
            const [max,warn,crit]=({cpu:[100,87,88],memory:[100,83,84],raidtemp:[120,100,102],
                inlet:[60,42,45],outlet:[100,75,77],fsutil:[100,80,90]})[s.group] ||
                (percent?[100,80,95]:[100,75,90]);
            const ratio=Math.max(0,Math.min(1,val/max));
            const tone=val>=crit?'bad':val>=warn?'warn':val<warn*.45?'low':val<warn*.75?'mid':'good';
            gauge.dataset.zone=tone;
            const degrees=x=>270*x/max+'deg';
            for(const [key,v] of Object.entries({pos:270*ratio+'deg',low:degrees(warn*.45),mid:degrees(warn*.75),
                warn:degrees(warn),crit:degrees(crit),active:'var(--sh-'+tone+')'})) gauge.style.setProperty('--'+key,v);
            add(gauge,'track');
            add(gauge,'fill');
            add(gauge,'needle');
            const unit=['cups','bandwidth'].includes(s.group) && s.unit!=='%'?'':percent?' %':' °C';
            add(gauge,'number',Number(val.toFixed(1)).toLocaleString('ru-RU')+unit);
            if (tone==='warn'||tone==='bad') add(tile,'alert',tone==='bad'?'Критично':'Внимание').dataset.tone=tone;
            gauge.title=tip(s)+'\nПороги шкалы '+warn+unit+' / '+crit+unit+' · не триггеры Zabbix';
        };
        const hottest=xs=>xs.sort((a,b)=>(b.c??-Infinity)-(a.c??-Infinity))[0];
        const cpus=list('cpu');
        for(const s of cpus.slice(0,4)) dial(s,s.label);
        if(cpus.length>4) dial(hottest(cpus.slice(4)),'Прочие CPU · макс.');
        dial(hottest(list('memory')),'Память · макс.');
        dial(hottest(list('raidtemp')),'Контроллер RAID');
        if (!gauges.children.length) for(const s of list('temp','inlet','outlet','thermal').filter(s=>!s.reason && !/margin/i.test(s.id)).slice(0,4)) dial(s,s.label);
        const best=xs=>xs.find(s=>!s.reason && s.value!==null) || xs[0];
        const loads=list('cpuutil');
        if (loads.some(s=>!s.reason)) for (const s of loads) dial(s,s.label);
        else if (list('cups').length) dial(best(list('cups')),'Активность CPU · CUPS');
        else if (loads.length) dial(loads[0],loads[0].label);
        const ram=best(list('ramutil'));
        if (ram) dial(ram,ram.label);
        else if (list('bandwidth').length) dial(best(list('bandwidth')),'Канал памяти · CUPS');
        const volumes=new Map();
        for (const s of list('fsutil')) if (!volumes.has(s.id)||volumes.get(s.id).reason) volumes.set(s.id,s);
        for (const s of volumes.values()) dial(s,s.label);
        const rows=(parent,s,label)=>{
            const r=add(parent,'row');
            r.title=tip(s);
            add(r,'key',label||s.label);
            add(r,'value',s.text).dataset.tone=s.tone;
        };
        const raid=list('raid');
        if (raid.length || data.inventory) {
            const block=add(root,'section');
            add(block,'heading','RAID-массивы');
            for (const s of raid) rows(block,s,s.role==='raid'?s.label:s.id);
            const inv=data.inventory;
            if (inv && (!inv.t || data.now-inv.t>900 || !inv.arrays.length)) {
                add(block,'note',inv.t && data.now-inv.t>900?'Сведения о RAID устарели':'Нет актуальных сведений о массивах').dataset.tone='warn';
            }
            else if (inv) for (const a of inv.arrays) {
                const state=x=>{
                    const v=String(x||'').trim();
                    if (/^(optl|optimal|onln|online|ok)$/i.test(v)) return ['В норме','ok'];
                    if (/^(rbld|rebuild.*)$/i.test(v)) return ['Восстановление','warn'];
                    if (/^(dgrd|pdgd|.*degraded)$/i.test(v)) return ['Деградация','bad'];
                    if (/^(offln|ofln|offline|failed|msng|missing|bad)$/i.test(v)) return [v,'bad'];
                    return [v||'Неизвестно','plain'];
                };
                const box=add(block,'array',undefined,'details');
                box.dataset.section='vd-'+a.controller+'-'+a.vd;
                const [status,tone]=state(a.state);
                const summary=add(box,'summary',[a.controller,'VD '+a.vd,a.level].filter(Boolean).join(' · '),'summary');
                add(summary,'status',status,'span').dataset.tone=tone;
                add(box,'note','Объём '+(a.size||'—')+' · Дисков '+a.drives.length+(a.expected?' из '+a.expected:''));
                if (!a.drives.length) continue;
                const table=add(box,'table');
                for (const h of ['Слот','Модель','Объём','Состояние']) add(table,'column',h);
                for (const disk of a.drives) {
                    for (const k of ['slot','model','size']) add(table,'cell',disk[k]||'—');
                    const [txt,color]=state(disk.state);
                    add(table,'cell',txt+(disk.temperature?' · '+disk.temperature+' °C':'')).dataset.tone=color;
                }
            }
        }
        const disks=list('disk');
        if(disks.length) {
            const block=add(root,'section');
            add(block,'heading','Дисковые отсеки · '+disks.length);
            const grid=add(block,'slots');
            const known=new Set();
            for(const s of disks) {
                const label=s.idx && !known.has(s.idx)?s.idx:s.id;
                known.add(s.idx);
                const cell=add(grid,'slot',label);
                cell.dataset.tone=s.reason?'unknown':s.tone;
                cell.title=s.text+'\n'+tip(s);
                cell.tabIndex=0;
                cell.setAttribute('aria-label',s.label+' · '+s.text);
            }
            add(block,'note','● установлен    ○ пусто    ? неизвестно    ! проверьте');
        }
        const fans=list('fan');
        if(fans.length) {
            const block=add(root,'section');
            add(block,'heading','Вентиляторы · '+fans.length);
            const peak=Math.max(1,...fans.map(s=>s.value??0));
            for(const s of fans) {
                const line=add(block,'fan');
                line.title=tip(s);
                add(line,'key',s.label);
                const bar=add(line,'bar');
                add(bar,'level').style.width=Math.max(0,(s.value??0)/peak*100)+'%';
                add(line,'value',s.text).dataset.tone=s.value===0?'warn':'plain';
            }
        }
        const states=list('state');
        if(states.length) {
            const block=add(root,'section');
            add(block,'heading','Состояние компонентов');
            for(const s of states) rows(block,s);
        }
        const more=add(root,'section',undefined,'details');
        more.dataset.section='metrics';
        add(more,'heading','Все датчики · '+sensors.length,'summary');
        const search=add(more,'search',undefined,'input');
        search.type='search';search.placeholder='Поиск по имени, ключу или типу';
        search.setAttribute('aria-label',search.placeholder);
        const items=sensors.map(s=>{
            const card=add(more,'entry');
            rows(card,s,s.id);
            add(card,'note',[s.key,s.tag,stamp(s),s.reason&&s.v?'Последнее значение '+s.v:''].filter(Boolean).join(' · '));
            return [card,[s.id,s.name,s.key,s.tag,s.label,s.text].join(' ').toLowerCase()];
        });
        search.addEventListener('input',()=>{
            for(const [card,name] of items) card.hidden=!name.includes(search.value.trim().toLowerCase());
        });
        const facts=list('power','inlet','outlet','psu');
        if(facts.length) {
            const block=add(root,'section');
            add(block,'heading','Электропитание и воздух');
            const grid=add(block,'facts');
            for(const s of facts) rows(grid,s);
        }
    }
}
