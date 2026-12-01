# Adds "QRelay" to the Start menu (and the desktop with -Desktop), pointing at
# release\QRelay\QRelay.exe with the QRelay icon. The exe itself is Electron's
# stock electron.exe, so its own icon is Electron's; the shortcut carries ours.
param([switch]$Desktop)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$root = Join-Path $PSScriptRoot 'release\QRelay'
$exe = Join-Path $root 'QRelay.exe'
if (-not (Test-Path $exe)) { throw "Build it first: npm run desktop:dist (from the project root)." }

# An .ico may hold a PNG directly; scale the app icon to 256 px and wrap it.
$ico = Join-Path $root 'QRelay.ico'
$src = [System.Drawing.Image]::FromFile((Join-Path $PSScriptRoot 'icon.png'))
$bmp = New-Object System.Drawing.Bitmap 256, 256
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.InterpolationMode = 'HighQualityBicubic'
$g.DrawImage($src, 0, 0, 256, 256)
$g.Dispose(); $src.Dispose()
$ms = New-Object System.IO.MemoryStream
$bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose()
$png = $ms.ToArray()
$w = New-Object System.IO.BinaryWriter([System.IO.File]::Create($ico))
$w.Write([UInt16]0); $w.Write([UInt16]1); $w.Write([UInt16]1)
$w.Write([Byte]0); $w.Write([Byte]0); $w.Write([Byte]0); $w.Write([Byte]0)
$w.Write([UInt16]1); $w.Write([UInt16]32); $w.Write([UInt32]$png.Length); $w.Write([UInt32]22)
$w.Write($png); $w.Close()

$shell = New-Object -ComObject WScript.Shell
$places = @([Environment]::GetFolderPath('Programs'))
if ($Desktop) { $places += [Environment]::GetFolderPath('Desktop') }
foreach ($dir in $places) {
  $lnk = $shell.CreateShortcut((Join-Path $dir 'QRelay.lnk'))
  $lnk.TargetPath = $exe
  $lnk.WorkingDirectory = $root
  $lnk.IconLocation = "$ico,0"
  $lnk.Description = 'Send files as a stream of QR codes'
  $lnk.Save()
  "Shortcut: $dir\QRelay.lnk"
}
