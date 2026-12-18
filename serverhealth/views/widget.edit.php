<?php
(new CWidgetFormView($data))
    ->addField(new CWidgetFieldMultiSelectHostView($data['fields']['hostids']))
    ->addField(new CWidgetFieldTextBoxView($data['fields']['raidkey']))
    ->addField(new CWidgetFieldTextBoxView($data['fields']['aliases']))
    ->show();
