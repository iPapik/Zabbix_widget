<?php
namespace Modules\ServerHealth\Includes;

use Zabbix\Widgets\CWidgetForm;
use Zabbix\Widgets\CWidgetField;
use Zabbix\Widgets\Fields\CWidgetFieldMultiSelectHost;
use Zabbix\Widgets\Fields\CWidgetFieldTextBox;

class WidgetForm extends CWidgetForm {
    public function addFields(): self {
        return $this
            ->addField((new CWidgetFieldMultiSelectHost('hostids', 'Сервер'))
                ->setMultiple(false)
                ->setFlags(CWidgetField::FLAG_NOT_EMPTY | CWidgetField::FLAG_LABEL_ASTERISK))
            ->addField(new CWidgetFieldTextBox('raidkey', 'Ключ состояния RAID (необязательно)'))
            ->addField(new CWidgetFieldTextBox('aliases', 'Привязки датчиков (роль=имя или ключ через |)'));
    }
}
