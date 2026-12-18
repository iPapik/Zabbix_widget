$ErrorActionPreference = 'Stop'
function Invoke-RaidFixture {
    $global:LASTEXITCODE=0
    '{"Controllers":[{"Command Status":{"Status":"Success","Controller":0},"Response Data":{"/c0/v7":[{"DG/VD":"2/7","TYPE":"RAID1","State":"Optl","Size":"2 TB"}],"PDs for VD 7":[{"EID:Slt":"20:2","Model":"Example","SN":"PRIVATE","State":"Onln","Size":"2 TB"}],"VD7 Properties":{"Number of Drives Per Span":2,"Span Depth":1}}}]}'
}
$code = (Get-Content -Raw ./extras/read-raid.ps1).Replace('& $StorCli ', 'Invoke-RaidFixture ')
$json = & ([scriptblock]::Create($code)) -StorCli ./tests/raid.ps1
$vd = ($json | ConvertFrom-Json).arrays[0]
if ($json -match 'PRIVATE' -or $vd.vd -ne '7' -or $vd.drives[0].slot -ne '20:2' -or $vd.expected -ne 2) { throw 'Array mismatch' }
