# For a Windows Zabbix agent. Read-only, no controller configuration commands.
param([string]$StorCli = 'C:\Program Files\StorCLI\storcli64.exe')
$ErrorActionPreference = 'Stop'
if (-not (Test-Path -LiteralPath $StorCli -PathType Leaf)) { throw 'StorCLI not found' }
$lines = & $StorCli '/call/vall' 'show' 'all' 'J'
if ($LASTEXITCODE -ne 0) { throw 'StorCLI query failed' }
$result = ($lines -join [Environment]::NewLine) | ConvertFrom-Json
$arrays = @()
foreach ($controller in $result.Controllers) {
    $status = $controller.'Command Status'
    if ($status.Status -ne 'Success') { throw 'Controller unavailable' }
    $data = $controller.'Response Data'
    foreach ($section in $data.PSObject.Properties) {
        if ($section.Name -notmatch '^/c\d+/v\d+$|^VD LIST$') { continue }
        foreach ($vd in $section.Value) {
            if ($vd.'DG/VD' -notmatch '^\s*(\d+)/(\d+)\s*$') { continue }
            $vdId = $Matches[2]
            $drives = @()
            foreach ($disk in $data."PDs for VD $vdId") {
                if ($null -eq $disk) { continue }
                $drives += [ordered]@{
                    slot = $disk.'EID:Slt'
                    model = ([string]$disk.Model).Trim()
                    size = $disk.Size
                    state = $disk.State
                }
            }
            $properties = $data."VD$vdId Properties"
            $expected = $null
            if ($properties.'Number of Drives Per Span' -and $properties.'Span Depth') {
                $expected = [int]$properties.'Number of Drives Per Span' * [int]$properties.'Span Depth'
            }
            $arrays += [ordered]@{
                controller = 'C' + $status.Controller
                vd = $vdId
                level = $vd.TYPE
                size = $vd.Size
                state = $vd.State
                expected = $expected
                drives = $drives
            }
        }
    }
}
if ($arrays.Count -eq 0) { throw 'No supported virtual drives returned by StorCLI' }
[ordered]@{arrays=$arrays} | ConvertTo-Json -Depth 6 -Compress
