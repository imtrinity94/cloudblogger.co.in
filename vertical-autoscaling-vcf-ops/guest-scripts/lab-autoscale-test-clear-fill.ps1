$ErrorActionPreference = 'Stop'
# Test only: removes the file written by lab-autoscale-test-fill-disk.ps1
try {
    $file = '[DRIVE_LETTER]:\autoscale-test-fill.bin'
    if (Test-Path $file) { Remove-Item $file -Force -ErrorAction Stop }
    $vol = Get-Volume -DriveLetter '[DRIVE_LETTER]' -ErrorAction Stop
    Write-Output ('RESULT=0 [DRIVE_LETTER]: ' + [math]::Round(($vol.Size - $vol.SizeRemaining) * 100 / $vol.Size) + '% used of ' + [math]::Round($vol.Size / 1GB) + 'GB')
} catch {
    Write-Output ('RESULT=1 ' + $_.Exception.Message)
    exit 1
}
