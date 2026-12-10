$base = 'http://localhost:3000'
function PostJson($url, $bodyObj, $headers) {
  $args = @{ Uri = $url; Method = 'POST'; ContentType = 'application/json'; Body = ($bodyObj | ConvertTo-Json -Depth 10); UseBasicParsing = $true; SkipHttpErrorCheck = $true; TimeoutSec = 45 }
  if ($headers) { $args.Headers = $headers }
  Invoke-WebRequest @args
}

Write-Host "`n=== 1. Frontend health ==="
$fh = Invoke-WebRequest -Uri 'http://localhost:5173/' -UseBasicParsing -TimeoutSec 20 -ErrorAction SilentlyContinue
"Frontend / => $($fh.StatusCode)"

Write-Host "`n=== 2. Admin login ==="
$login = Invoke-WebRequest -Uri "$base/api/admin/login" -Method POST -ContentType 'application/json' -Body (@{ email='sirroshan999@gmail.com'; password='789257' } | ConvertTo-Json) -UseBasicParsing -SkipHttpErrorCheck -TimeoutSec 25
"Login => $($login.StatusCode): $($login.Content.Substring(0,[Math]::Min(120,$login.Content.Length)))"
if (-not $login.Content) { Write-Host "LOGIN FAILED - no content"; exit 1 }
$token = ($login.Content | ConvertFrom-Json).token
"Token len: $($token.Length)"
$h = @{ Authorization = "Bearer $token" }

Write-Host "`n=== 3. Public chat ==="
$chatBody = @{ message='What are Sagar`s top skills?'; languageCode='en-IN'; languageName='English' }
$chat = PostJson "$base/api/assistant/chat" $chatBody $null
"Public chat => $($chat.StatusCode): $($chat.Content.Substring(0,[Math]::Min(200,$chat.Content.Length)))"

Write-Host "`n=== 4. MCP tools list (admin) ==="
$t = Invoke-WebRequest -Uri "$base/api/admin/ai/tools" -Headers $h -UseBasicParsing -SkipHttpErrorCheck -TimeoutSec 20
"Admin tools => $($t.StatusCode), count=$((($t.Content | ConvertFrom-Json).tools).Count)"

Write-Host "`n=== 5. Admin create_project needs confirmation (409) ==="
$c3 = PostJson "$base/api/admin/ai/tools/execute" @{ name='create_project'; args=@{ title='Verification Project'; category='Data Analytics'; shortDescription='MCP smoke test project.' } } $h
"create w/o token => $($c3.StatusCode): $($c3.Content.Substring(0,[Math]::Min(140,$c3.Content.Length)))"
$ct = ($c3.Content | ConvertFrom-Json).confirmationToken
"confirmation token present: $([bool]$ct)"

Write-Host "`n=== 6. Admin create_project WITH token ==="
$c4 = PostJson "$base/api/admin/ai/tools/execute" @{ name='create_project'; args=@{ title='Verification Project'; category='Data Analytics'; shortDescription='MCP smoke test project.' }; confirmationToken=$ct } $h
"create w/ token => $($c4.StatusCode): $($c4.Content.Substring(0,[Math]::Min(140,$c4.Content.Length)))"
$projId = ($c4.Content | ConvertFrom-Json).result.id
"projectId=$projId"

Write-Host "`n=== 7. Admin delete_project WITH token ==="
$d3 = PostJson "$base/api/admin/ai/tools/execute" @{ name='delete_project'; args=@{ id=$projId }; confirmationToken=$ct } $h
"delete w/ token => $($d3.StatusCode): $($d3.Content.Substring(0,[Math]::Min(140,$d3.Content.Length)))"

Write-Host "`n=== 8. Credential vault ==="
$cred = PostJson "$base/api/admin/ai/credentials" @{ providerId='gemini'; label='smoke-test'; apiKey='TEST_smoke_key_ABCDEFGH_1234567890'; reauthPassword='789257' } $h
"credential add => $($cred.StatusCode): $($cred.Content.Substring(0,[Math]::Min(160,$cred.Content.Length)))"
$credId = ($cred.Content | ConvertFrom-Json).credential.id
"credId=$credId"
$l = Invoke-WebRequest -Uri "$base/api/admin/ai/credentials" -Headers $h -UseBasicParsing -SkipHttpErrorCheck -TimeoutSec 20
"cred list => $($l.StatusCode): $($l.Content.Substring(0,[Math]::Min(160,$l.Content.Length)))"
$dcred = Invoke-WebRequest -Uri "$base/api/admin/ai/credentials/$credId" -Method DELETE -ContentType 'application/json' -Headers $h -Body (@{ reauthPassword='789257' } | ConvertTo-Json) -UseBasicParsing -SkipHttpErrorCheck -TimeoutSec 20
"cred delete => $($dcred.StatusCode)"

Write-Host "`n=== 9. Failover /knowledge ==="
$f = Invoke-WebRequest -Uri "$base/api/admin/ai/failover" -Headers $h -UseBasicParsing -SkipHttpErrorCheck -TimeoutSec 20
"failover => $($f.StatusCode)"
Write-Host "`n=== SMOKE TEST COMPLETE ==="
