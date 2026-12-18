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
        const u = clean(s.unit).replace(/^!/,'');
        const raw = String(s.v ?? '').trim();
        const numeric = /^[-+]?\d+(?:[.,]\d+)?(?:e[+-]?\d+)?$/i.test(raw);
        const age = now-s.t;
        const reason = s.unsupported ? 'Не поддерживается' : !s.t ? 'Нет истории' :
            !raw || /^(?:na|n\/a|null|unknown|unavailable)$/i.test(raw) ? 'Нет показаний' :
            age > (['cpuutil','ramutil'].includes(s.role) ? 900 : s.numeric ? 4500 : 93600) ? 'Устарело' : '';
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
        else if (raid && /array|volume|virtual drive|virtual disk|logical drive|массив/.test(n)) {group='raid';label='Массив · '+label;}
        else if (psu && !fan) {group='state';label='Блок питания'+suffix;}
        else if (mem && /status|presence|error|ecc|состояние/.test(n) && !/cpu\s*\d+\s*[a-h]\d/.test(id)) {
            group='state';label=cpu?'Память процессора'+suffix:'Память · '+label;
        }
        else if (cpu && /status|presence|processor|состояние/.test(n) && !/dimm|mem|cpu\s*\d+\s*[a-h]\d/.test(id)) {
            group='state';label='Процессор'+suffix;
        }
        else if (/power state|pwr state/.test(id)) {group='state';label='Питание сервера';}
        if (s.role) {
            group=s.role;
            label=({cpuutil:'Загрузка процессора',ramutil:'Занято памяти',raid:'Состояние RAID',
                cpu:'Процессор'+suffix,memory:'Память'+suffix,power:'Потребление сервера',
                inlet:'Воздух на входе',outlet:'Воздух на выходе',disk:'Отсек'+suffix})[group] || label;
        }
        const degree=/^(?:°?f|degrees? f|fahrenheit)$/.test(u)?'°F':/^(?:k|degrees? k|kelvin)$/.test(u)?'K':'°C';
        const temp = ['cpu','memory','raidtemp','inlet','outlet','temp','thermal'].includes(group) && (isTemp || s.role) && !/margin/.test(id);
        const units = temp ? degree : /^(w|watts?|вт)$/.test(u)?'Вт':/^(v|volts?)$/.test(u)?'В':
            /rpm/.test(u)?'об/мин':/util$/.test(group)?'%':s.unit;
        const c = value === null ? null : degree==='°F'?(value-32)*5/9:degree==='K'?value-273.15:value;
        let tone='plain', text=reason || raw;
        if (!reason) {
            if (/^(?:no faults? (?:detected|present)|no errors?|ok|normal)$/i.test(raw)) text='В норме';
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
        if (!sensors.length) return add(root,'note','Нет элементов IPMI. Проверьте обнаружение датчиков в разделе «Последние данные».');
        if (!sensors.some(s=>!s.reason && !s.group.endsWith('util'))) add(root,'note','Нет актуальных показаний оборудования').dataset.tone='warn';
        const gauges=add(root,'gauges');
        const dial=(s,title)=>{
            if (!s) return;
            const tile=add(gauges,'tile');
            tile.title=tip(s);
            add(tile,'caption',title);
            if (s.c===null) return add(tile,'missing',s.reason || 'Нет числа');
            const gauge=add(tile,'dial');
            const max=s.group==='raidtemp'?120:100;
            const angle=270*Math.min(1,Math.max(0,s.c/max));
            gauge.style.setProperty('--pos',angle+'deg');
            add(gauge,'track');
            add(gauge,'fill');
            add(gauge,'needle');
            add(gauge,'number',Math.round(s.c)+' °C');
            gauge.title=tip(s)+'\nШкала 0–'+max+' °C · цвета ориентировочные';
        };
        const hottest=xs=>xs.sort((a,b)=>(b.c??-Infinity)-(a.c??-Infinity))[0];
        const cpus=list('cpu');
        for(const s of cpus.slice(0,4)) dial(s,s.label);
        if(cpus.length>4) dial(hottest(cpus.slice(4)),'Прочие CPU · макс.');
        dial(hottest(list('memory')),'Память · макс.');
        dial(hottest(list('raidtemp')),'Контроллер RAID');
        if (!gauges.children.length) for(const s of list('temp','inlet','outlet','thermal').filter(s=>!s.reason && !/margin/i.test(s.id)).slice(0,4)) dial(s,s.label);
        const rows=(parent,s,label)=>{
            const r=add(parent,'row');
            r.title=tip(s);
            add(r,'key',label||s.label);
            add(r,'value',s.text).dataset.tone=s.tone;
        };
        const facts=list('cpuutil','ramutil','power','inlet','outlet','psu','raid');
        if(facts.length) {
            const block=add(root,'facts');
            for(const s of facts) rows(block,s);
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
    }
}
