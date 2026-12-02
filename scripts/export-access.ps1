# Dumps every user table of an Access database (.accdb/.mdb/.accde) to JSON files.
# Uses the Access database engine (DAO) that is installed with Microsoft Office / Access Runtime.
# Usage: powershell -ExecutionPolicy Bypass -File export-access.ps1 -Database <file> -OutDir <folder>
param(
  [Parameter(Mandatory = $true)][string]$Database,
  [Parameter(Mandatory = $true)][string]$OutDir
)
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

$dbe = New-Object -ComObject DAO.DBEngine.120
$db = $dbe.OpenDatabase((Resolve-Path $Database).Path, $false, $true)
$utf8 = New-Object System.Text.UTF8Encoding($false)

foreach ($t in $db.TableDefs) {
  if ($t.Name -like 'MSys*' -or $t.Name -like '~*') { continue }
  if ($t.Connect) { continue }   # skip linked tables - export them from their own file
  $rows = New-Object System.Collections.ArrayList
  $rs = $db.OpenRecordset("SELECT * FROM [$($t.Name)]")
  while (-not $rs.EOF) {
    $o = [ordered]@{}
    foreach ($f in $rs.Fields) {
      # 11 = OLE object, 15 = GUID, 101 = attachment -> skip binary content
      if ($f.Type -eq 11 -or $f.Type -eq 101) { continue }
      $v = $f.Value
      if ($v -is [System.DBNull]) { $v = $null }
      elseif ($v -is [datetime]) { $v = $v.ToString('s') }
      elseif ($v -is [decimal]) { $v = [double]$v }
      $o[$f.Name] = $v
    }
    [void]$rows.Add($o)
    $rs.MoveNext()
  }
  $rs.Close()
  $json = ConvertTo-Json -InputObject @($rows) -Depth 3 -Compress
  if ($rows.Count -eq 0) { $json = '[]' }
  $file = Join-Path $OutDir ($t.Name + '.json')
  [System.IO.File]::WriteAllText($file, $json, $utf8)
  Write-Output ("{0}`t{1}" -f $t.Name, $rows.Count)
}
$db.Close()
