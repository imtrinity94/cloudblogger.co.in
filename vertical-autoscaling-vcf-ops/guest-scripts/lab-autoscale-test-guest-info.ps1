$ErrorActionPreference = 'Stop'
# Test check only: what the guest itself sees after a scale-up
$cs = Get-CimInstance -ClassName Win32_ComputerSystem
$vols = Get-Volume | Where-Object { $_.DriveLetter } | ForEach-Object { $_.DriveLetter + ':' + [math]::Round($_.Size / 1GB) + 'GB' }
Write-Output ('CPU=' + $cs.NumberOfLogicalProcessors + ' MEM_GB=' + [math]::Round($cs.TotalPhysicalMemory / 1GB, 1) + ' VOLUMES=' + ($vols -join ','))
