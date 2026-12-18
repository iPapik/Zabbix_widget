<?php
namespace Modules\ServerHealth\Actions;

use API;
use CControllerDashboardWidgetView;
use CControllerResponseData;

class WidgetView extends CControllerDashboardWidgetView {
    protected function doAction(): void {
        $ids = (array) ($this->fields_values['hostids'] ?? []);
        $id = reset($ids);
        $key = trim((string) ($this->fields_values['raidkey'] ?? ''));
        $payload = ['error' => 'Выбери доступный сервер в настройках виджета.'];
        if (is_scalar($id) && preg_match('/^[1-9][0-9]*$/D', (string) $id)) {
            $hosts = API::Host()->get(['output' => ['name', 'status'], 'hostids' => [$id]]);
            if ($hosts) {
                $payload = (int) $hosts[0]['status'] === 0
                    ? $this->loadData((string) $id, $hosts[0]['name'], $key)
                    : ['error' => 'Мониторинг узла отключён.'];
            }
        }
        $this->setResponse(new CControllerResponseData([
            'name' => $this->getInput('name', $this->widget->getName()),
            'hardware' => $payload, 'user' => ['debug_mode' => $this->getDebugMode()]
        ]));
    }

    private function loadData(string $id, string $name, string $raid): array {
        // Inspect metadata first. Never send unrelated host item values to the client.
        $all = API::Item()->get(['hostids' => [$id], 'filter' => ['status' => 0],
            'output' => ['itemid','name','key_','type','units','ipmi_sensor','master_itemid','value_type'],
            'selectTags' => ['tag','value']]);
        $roles = ['cpu','memory','raidtemp','raid','disk','fan','power','inlet','outlet','psu','other','temp','cpuutil','ramutil','fsutil'];
        $aliases = [];
        foreach (explode('|', (string) ($this->fields_values['aliases'] ?? '')) as $pair) {
            [$role,$target] = array_pad(explode('=', $pair, 2), 2, '');
            if (in_array(trim($role), $roles, true) && trim($target) !== '') {
                $aliases[trim($target)] = trim($role);
            }
        }
        $fixed = ['system.cpu.util'=>'cpuutil', 'vm.memory.size[pused]'=>'ramutil',
            'vm.memory.util'=>'ramutil', 'serverhealth.raid'=>'inventory'];
        if ($raid !== '' && $raid !== 'serverhealth.raid') {
            $fixed[$raid] = 'raid';
        }
        $sources = [];
        foreach ($all as $row) {
            if ((int) $row['type'] === 12 || $row['key_'] === 'ipmi.get') {
                $sources[$row['itemid']] = true;
            }
        }
        for ($depth = 0; $depth < 3; $depth++) {
            foreach ($all as $row) {
                if (isset($sources[$row['master_itemid'] ?? 0])) {
                    $sources[$row['itemid']] = true;
                }
            }
        }
        $selected = [];
        foreach ($all as $row) {
            $key = $row['key_'];
            if ($key === 'ipmi.get' || (int) $row['value_type'] === 5) continue;
            $tag = '';
            $isIpmi = isset($sources[$row['itemid']]) || preg_match('/^ipmi[._\[]/i', $key);
            foreach ($row['tags'] ?? [] as $t) {
                if (in_array(strtolower($t['tag']), ['sensor','sensor_type','ipmi_sensor_type'], true)) {
                    $tag = $t['value'];
                }
                if (strtolower($t['value']) === 'ipmi') $isIpmi = true;
            }
            $sensor = preg_replace('/^(id|name):/i', '', $row['ipmi_sensor'] ?? '');
            if (preg_match('/^ipmi[._](?:value|state_text|sensor|state)\[(.+)\]$/iD', $key, $matches)) {
                $sensor = trim($matches[1], '" ');
            }
            if ($sensor === '') $sensor = $row['name'];
            $role = $aliases[$key] ?? $aliases[$sensor] ?? $aliases[$row['name']] ?? $fixed[$key] ?? '';
            if (preg_match('/^vfs\.fs\.(?:dependent\.)?size\[(.+),pused\]$/D', $key, $volume)) {
                $sensor = trim($volume[1], '" ');
                $role = 'fsutil';
            }
            if (preg_match('/serial[ _.-]*(number|no)|серийн|(?:^|[._ ])(locate|identify|sn)(?:$|[._ ])/iu', $sensor.' '.$key)) continue;
            if (!$isIpmi && $role === '' && !preg_match('/\bipmi\b/i', $row['name'])) continue;
            $selected[$row['itemid']] = ['id'=>$sensor, 'name'=>$row['name'], 'key'=>$key,
                'unit'=>$row['units'], 'tag'=>$tag, 'role'=>$role,
                'numeric'=>in_array((int) $row['value_type'], [0,3], true)];
        }
        $metrics = [];
        $inventory = null;
        foreach (array_chunk(array_keys($selected), 400) as $ids) {
            $rows = API::Item()->get(['hostids'=>[$id], 'itemids'=>$ids,
                'output'=>['itemid','state','lastvalue','lastclock']]);
            foreach ($rows as $row) {
                $meta = $selected[$row['itemid']];
                if ($meta['role'] === 'inventory') {
                    $inventory = ['t'=>(int) $row['lastclock'], 'arrays'=>[]];
                    $doc = json_decode((string) ($row['lastvalue'] ?? ''), true);
                    if (!(int) $row['state'] && is_array($doc['arrays'] ?? null)) {
                        foreach ($doc['arrays'] as $vd) {
                            if (!is_array($vd) || !isset($vd['vd'])) continue;
                            $array = self::pick($vd, ['controller','vd','level','size','state','expected']);
                            $array['drives'] = [];
                            foreach (is_array($vd['drives'] ?? null) ? $vd['drives'] : [] as $disk) {
                                if (is_array($disk)) {
                                    $array['drives'][] = self::pick($disk, ['slot','model','size','state','temperature']);
                                }
                            }
                            $inventory['arrays'][] = $array;
                        }
                    }
                    continue;
                }
                $metrics[] = $selected[$row['itemid']] + ['unsupported'=>(int) $row['state'] !== 0,
                    'v'=>mb_substr((string) ($row['lastvalue'] ?? ''),0,256),
                    't'=>(int) ($row['lastclock'] ?? 0)];
            }
        }
        $events = API::Problem()->get(['hostids'=>[$id], 'recent'=>false,
            'output'=>['name','severity'], 'sortfield'=>'eventid', 'sortorder'=>'DESC']);
        usort($events, static fn($a,$b) => (int) $b['severity'] <=> (int) $a['severity']);
        return ['host'=>$name, 'now'=>time(), 'metrics'=>$metrics, 'inventory'=>$inventory, 'total'=>count($events),
            'events'=>array_slice($events,0,10)];
    }

    private static function pick(array $row, array $fields): array {
        $out = [];
        foreach ($fields as $field) {
            if (isset($row[$field]) && is_scalar($row[$field])) {
                $out[$field] = mb_substr((string) $row[$field], 0, 100);
            }
        }
        return $out;
    }
}
