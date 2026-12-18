<?php
class CControllerDashboardWidgetView {}
class API {
    public static array $items;
    public static function Item() { return new self; }
    public static function Problem() { return new self; }
    public function get($args) {
        if (isset($args['recent'])) return [];
        if (isset($args['itemids'])) return array_values(array_filter(self::$items,fn($i)=>in_array($i['itemid'],$args['itemids'])));
        return self::$items;
    }
}
require 'serverhealth/actions/WidgetView.php';
$widget = new Modules\ServerHealth\Actions\WidgetView();
$load = new ReflectionMethod($widget,'loadData');
API::$items = [];
foreach ([
 ['ipmi.get',12,0],['ipmi.value["CPU 1"]',18,1],['custom.rpm',12,0],
 ['custom.secondary',18,1],['system.cpu.util',0,0],['unrelated',0,0],['vd.status',0,0]
] as $idx=>$tuple) {
    [$key,$type,$master]=$tuple;
    API::$items[]=['itemid'=>$idx+1,'key_'=>$key,'name'=>'test','units'=>'','type'=>$type,'tags'=>[],
        'ipmi_sensor'=>$idx===2?'id:Fan 1':'','master_itemid'=>$master,'value_type'=>0,'state'=>0,'lastclock'=>1000,'lastvalue'=>'35'];
}
$out=$load->invoke($widget,'1','test','vd.status');
if (array_column($out['metrics'],'id')!==['CPU 1','Fan 1','test','test','test']) throw new Exception('selection');
if (array_column($out['metrics'],'role')!==['','','','cpuutil','raid']) throw new Exception('roles');
echo "OK\n";
