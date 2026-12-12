$ErrorActionPreference = 'Stop'
# Test only: fill [DRIVE_LETTER]: to [PERCENT] percent with one sparse-free file so VCF Operations sees a full disk
$letter = '[DRIVE_LETTER]'
$percent = [int]'[PERCENT]'
try {
    $vol = Get-Volume -DriveLetter $letter -ErrorAction Stop
    $used = $vol.Size - $vol.SizeRemaining
    $bytes = [int64]($vol.Size * $percent / 100) - $used
    if ($bytes -le 0) { Write-Output ('RESULT=0 already at ' + [math]::Round($used * 100 / $vol.Size) + '%'); exit 0 }
    $file = $letter + ':\autoscale-test-fill.bin'
    & fsutil file createnew $file $bytes | Out-Null
    if ($LASTEXITCODE -ne 0) { throw ('fsutil failed with ' + $LASTEXITCODE) }
    $vol = Get-Volume -DriveLetter $letter -ErrorAction Stop
    Write-Output ('RESULT=0 ' + $letter + ': now ' + [math]::Round(($vol.Size - $vol.SizeRemaining) * 100 / $vol.Size) + '% used')
} catch {
    Write-Output ('RESULT=1 ' + $_.Exception.Message)
    exit 1
}
