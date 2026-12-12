$ErrorActionPreference = 'Stop'
$letter = '[DRIVE_LETTER]'
Update-HostStorageCache
$max = (Get-PartitionSupportedSize -DriveLetter $letter).SizeMax
$current = (Get-Partition -DriveLetter $letter).Size
if ($max -gt $current) { Resize-Partition -DriveLetter $letter -Size $max }
$newSizeGb = [math]::Round((Get-Partition -DriveLetter $letter).Size / 1GB, 1)
Write-Output ('RESULT=0 SIZE_GB=' + $newSizeGb)
