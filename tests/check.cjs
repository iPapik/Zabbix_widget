const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
class Element {
 constructor(){this.dataset={}; this.style={setProperty:(key,val)=>this.style[key]=val};this.children=[]}
 append(el){this.children.push(el)}
 replaceChildren(){this.children=[]}
 setAttribute(k,v){this[k]=v}
 addEventListener(k,f){this[k]=f}
 all(){return [this,...this.children.flatMap(n=>n.all())]}
}
const document={createElement:()=>new Element()}, root=new Element();
const W=vm.runInNewContext(fs.readFileSync('serverhealth/assets/js/class.widget.js','utf8')+'\nWidgetServerHealth',{CWidget:class {},document});
const s=(id,v='32',unit='°C',tag='',numeric=true)=>({id,name:id,v,unit,tag,numeric,key:'ipmi.value['+id+']',t:1000});
const classify=x=>W.classify(x,1000);
for(const [id,unit,tag,want] of [
 ['CPU0_Temp','degrees C','','cpu'],['Temp 2','°C','Processor','cpu'],['CPU1 Temp','°C','','cpu'],
 ['01-Inlet Ambient','°C','','inlet'],['P1-DIMMA1 Temp','°C','','memory'],['CPU 2 DIMM','C','','memory'],
 ['02-CPU 1','°C','','cpu'],['CPU0_VR_Temp','°C','','thermal'],['CPU0_Tmargin','°C','','thermal'],
 ['RAID/HBA_1_Temp','°C','','raidtemp'],['System Board Exhaust Temp','°C','','outlet'],
 ['FAN1A','RPM','','fan'],['Vent 4','RPM','Fan','fan'],['PSU1_Vin','Volts','','psu'],
 ['System Level','W','','power'],['Unknown','V','Voltage','other'],['Rack','W','Power Supply','psu']
]) assert.equal(classify(s(id,'32',unit,tag)).group,want,id);
assert.equal(classify(s('CPU_CATERR','','','',false)).reason,'Нет показаний');
assert.equal(classify(s('CPU0_MEM_Status','presence detected','','',false)).text,'Обнаружена');
assert.equal(classify(s('CPU0_Status','processor presence detected','','',false)).text,'Обнаружен');
assert.equal(classify(s('CPU Temp','68','°F')).c,20);
assert.equal(classify({...s('OEM X'),role:'memory'}).group,'memory');
const d={host:'demo',now:1000,total:0,metrics:[s('CPU0_Temp'),s('FAN1','0','RPM'),s('Drive 1','Drive Fault','','Drive Slot',false),s('Drive 2','Vendor','','Drive Slot',false),s('N','8','V')]};
const find=k=>root.all().filter(n=>n.className==='sh80-'+k);
W.draw(root,d);
assert.equal(find('slot')[0].dataset.tone,'bad');
assert.equal(find('slot')[1].dataset.tone,'plain');
assert.equal(find('entry').length,5);
assert.equal(find('fan').length,1);
assert.equal(find('number')[0].textContent,'32 °C');
d.now=100000;
W.draw(root,d);
assert.equal(find('number').length,0);
if(process.argv[2]) {
 const data=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
 d.metrics=Object.entries(data.metrics).map(([id,v])=>s(id,v.v,/Temp|Tmargin/.test(id)?'°C':/Speed/.test(id)?'RPM':/Power/.test(id)?'W':/Vin|Vout/.test(id)?'V':'','',!v.v.startsWith('0x')));
 d.now=1000; W.draw(root,d);
 console.log('snapshot',find('number').map(n=>n.textContent),find('slot').length,find('fan').length);
 assert.equal(find('slot').length,24);assert.equal(find('fan').length,14);
 assert.equal(find('entry').length,d.metrics.length);
}
console.log('OK');
const sample=[s('CPU 1 Temp','88'),s('CPU 2 Temp','87'),s('CPU 3 Temp','34'),
 {...s('Processor','80','%'),role:'cpuutil'}, {...s('RAM','96','%'),role:'ramutil'},
 {...s('C:','91','%'),role:'fsutil'},s('PSU1_Pin','230','W'),s('Inlet_Temp','20'),s('FAN1','1250','RPM')];
W.draw(root,{host:'test',now:1000,metrics:sample,total:0,inventory:{t:999,arrays:[{controller:'C0',vd:'1',level:'RAID1',state:'Dgrd',drives:[{slot:'1:2',model:'Example',size:'2 TB',state:'Onln'}]}]}});
assert.deepEqual(find('dial').map(t=>t.dataset.zone),['bad','warn','low','warn','bad','bad']);
assert.equal(find('status')[0].textContent,'Деградация');
assert.equal(find('cell').length,4);
assert.equal(find('heading').at(-1).textContent,'Электропитание и воздух');
assert.equal(classify(s('Memory_CUPS','0','reserved')).group,'bandwidth');
assert.equal(classify(s('PSU1_Pin','250','')).label,'БП 1 · мощность на входе');
assert.equal(classify(s('PSU1_Pin','250','')).text,'250 Вт');
assert.equal(classify(s('VD 7 Status','Optimal','','',false)).group,'raid');
assert.equal(classify(s('HDD2_Status','Rebuild In Progress','','',false)).text,'Восстановление');
assert.equal(classify(s('Sys_Total_Power','616','')).text,'616 Вт');
