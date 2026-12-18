<?php
(new CWidgetView($data))
    ->addItem((new CDiv())->addClass('sh80-root'))
    ->setVar('hardware', $data['hardware'])
    ->show();
