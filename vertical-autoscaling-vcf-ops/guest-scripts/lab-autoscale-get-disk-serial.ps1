$ErrorActionPreference = 'Stop'
$letter = '[DRIVE_LETTER]'
$partition = Get-Partition -DriveLetter $letter
$disk = Get-Disk -Number $partition.DiskNumber
Write-Output ('SERIAL=' + $disk.SerialNumber.Trim())
