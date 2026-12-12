$ErrorActionPreference = 'Stop'
$letter = '[DRIVE_LETTER]'
try {
    $partition = Get-Partition -DriveLetter $letter -ErrorAction Stop
    $disk = Get-Disk -Number $partition.DiskNumber -ErrorAction Stop
    Write-Output ('SERIAL=' + $disk.SerialNumber.Trim())
} catch {
    Write-Output ('RESULT=1 ' + $_.Exception.Message)
    exit 1
}
