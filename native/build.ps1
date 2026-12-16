$csc = 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path $csc)) {
    throw "csc.exe not found at $csc"
}
$out = Join-Path $PSScriptRoot 'ScrcpyToolbar.exe'
$src = Join-Path $PSScriptRoot 'ScrcpyToolbar.cs'
& $csc /nologo /optimize+ /target:winexe /out:$out /r:System.Windows.Forms.dll /r:System.Drawing.dll $src
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Get-Item $out | Select-Object Name, Length
