$ErrorActionPreference = 'Stop'
$base = 'http://localhost:8084/api'
$passed = 0
$failed = 0
$results = @()

function Assert-True($cond, $name, $detail) {
  if ($cond) {
    $script:passed++
    $script:results += "[PASS] $name"
    Write-Host "[PASS] $name" -ForegroundColor Green
  } else {
    $script:failed++
    $script:results += "[FAIL] $name :: $detail"
    Write-Host "[FAIL] $name :: $detail" -ForegroundColor Red
  }
}

function Invoke-Json($method, $url, $body, $token) {
  $headers = @{ 'Content-Type' = 'application/json; charset=utf-8' }
  if ($token) { $headers['Authorization'] = "Bearer $token" }
  $json = if ($null -ne $body) { $body | ConvertTo-Json -Depth 8 -Compress } else { $null }
  try {
    if ($null -ne $json) {
      return Invoke-RestMethod -Uri $url -Method $method -Headers $headers -Body ([System.Text.Encoding]::UTF8.GetBytes($json))
    }
    return Invoke-RestMethod -Uri $url -Method $method -Headers $headers
  } catch {
    $resp = $_.ErrorDetails.Message
    if (-not $resp) { $resp = $_.Exception.Message }
    throw "HTTP $method $url failed: $resp"
  }
}

Write-Host "=== CS E2E START ===" -ForegroundColor Cyan

# 1) Visitor A register
$regA = Invoke-Json POST "$base/customer-service/visitor/register" @{ nickname = 'E2E访客A'; source = 'WEBSITE'; deviceType = 'PC' } $null
Assert-True ($regA.code -eq 0 -and $regA.data.token -and $regA.data.visitorId) '访客A注册' ($regA | ConvertTo-Json -Compress)
$tokenA = $regA.data.token
$visitorA = $regA.data.visitorId

# 2) Create session A
$sessionA = Invoke-Json POST "$base/customer-service/session/create" @{ source = 'WEBSITE'; deviceType = 'PC' } $tokenA
Assert-True ($sessionA.code -eq 0 -and $sessionA.data.id -and ($sessionA.data.status -eq 'WAITING' -or $sessionA.data.status -eq 'ACTIVE')) '访客A创建会话' ($sessionA | ConvertTo-Json -Compress)
$sidA = $sessionA.data.id

# 3) Current session idempotent
$cur = Invoke-Json GET "$base/customer-service/session/current" $null $tokenA
Assert-True ($cur.code -eq 0 -and $cur.data.id -eq $sidA) '获取当前会话' ($cur | ConvertTo-Json -Compress)

# 4) Create again returns same open session
$sessionA2 = Invoke-Json POST "$base/customer-service/session/create" @{ source = 'WEBSITE'; deviceType = 'PC' } $tokenA
Assert-True ($sessionA2.code -eq 0 -and $sessionA2.data.id -eq $sidA) '重复创建返回同一未关闭会话' ($sessionA2 | ConvertTo-Json -Compress)

# 5) Admin login
$login = Invoke-Json POST "$base/auth/login" @{ username = 'admin'; password = 'admin123' } $null
Assert-True ($login.code -eq 0 -and $login.data.token) '管理员登录' ($login | ConvertTo-Json -Compress)
$adminToken = $login.data.token

# 6) Agent online
$online = Invoke-Json POST "$base/admin/customer-service/agent/online" @{} $adminToken
Assert-True ($online.code -eq 0 -and $online.data.status -eq 'ONLINE') '客服上线' ($online | ConvertTo-Json -Compress)
$agentId = $online.data.id

# 7) List sessions contains A
$list = Invoke-Json GET "$base/admin/customer-service/sessions?pageNo=1&pageSize=50" $null $adminToken
$found = $false
foreach ($s in $list.data.records) { if ($s.id -eq $sidA) { $found = $true } }
Assert-True ($list.code -eq 0 -and $found) '后台会话列表包含访客A' ("total=$($list.data.total)")

# 8) Accept if WAITING
$detail = Invoke-Json GET "$base/admin/customer-service/sessions/$sidA" $null $adminToken
if ($detail.data.status -eq 'WAITING') {
  $acc = Invoke-Json POST "$base/admin/customer-service/sessions/$sidA/accept" @{} $adminToken
  Assert-True ($acc.code -eq 0 -and $acc.data.status -eq 'ACTIVE') '接入会话' ($acc | ConvertTo-Json -Compress)
} else {
  Assert-True ($detail.data.status -eq 'ACTIVE') '会话已自动分配为ACTIVE' ($detail | ConvertTo-Json -Compress)
}

# 9) Visitor send message
$clientId1 = "e2e_v_" + [guid]::NewGuid().ToString('N')
$msgV1 = Invoke-Json POST "$base/customer-service/messages/send" @{
  sessionId = $sidA
  clientMessageId = $clientId1
  content = '你好，我想咨询报废车回收价格'
} $tokenA
Assert-True ($msgV1.code -eq 0 -and $msgV1.data.id -and $msgV1.data.content -like '*报废车*') '访客发送文本消息' ($msgV1 | ConvertTo-Json -Compress)
$msgV1Id = $msgV1.data.id

# 10) Idempotent resend
$msgV1b = Invoke-Json POST "$base/customer-service/messages/send" @{
  sessionId = $sidA
  clientMessageId = $clientId1
  content = '你好，我想咨询报废车回收价格'
} $tokenA
Assert-True ($msgV1b.code -eq 0 -and $msgV1b.data.id -eq $msgV1Id) '消息幂等(同clientMessageId不重复入库)' ("id1=$msgV1Id id2=$($msgV1b.data.id)")

# 11) Agent reply
$clientId2 = "e2e_a_" + [guid]::NewGuid().ToString('N')
$msgA1 = Invoke-Json POST "$base/admin/customer-service/messages/send" @{
  sessionId = $sidA
  clientMessageId = $clientId2
  content = '您好，请提供车辆品牌型号和所在地区，我们评估报价。'
} $adminToken
Assert-True ($msgA1.code -eq 0 -and $msgA1.data.senderType -eq 'AGENT') '客服回复消息' ($msgA1 | ConvertTo-Json -Compress)

# 12) History both sides
$histV = Invoke-Json GET "$base/customer-service/messages?sessionId=$sidA&limit=50" $null $tokenA
$histA = Invoke-Json GET "$base/admin/customer-service/messages?sessionId=$sidA&limit=50" $null $adminToken
$hasVisitor = ($histV.data | Where-Object { $_.id -eq $msgV1Id }).Count -gt 0
$hasAgent = ($histA.data | Where-Object { $_.id -eq $msgA1.data.id }).Count -gt 0
Assert-True ($histV.code -eq 0 -and $hasVisitor) '访客拉历史含自己消息' ("count=$($histV.data.Count)")
Assert-True ($histA.code -eq 0 -and $hasAgent) '客服拉历史含回复消息' ("count=$($histA.data.Count)")

# 13) Mark read
$readV = Invoke-Json POST "$base/customer-service/messages/read" @{ sessionId = $sidA; lastReadMessageId = $msgA1.data.id } $tokenA
$readA = Invoke-Json POST "$base/admin/customer-service/messages/read" @{ sessionId = $sidA; lastReadMessageId = $msgV1Id } $adminToken
Assert-True ($readV.code -eq 0 -and $readA.code -eq 0) '双方更新已读游标' "v=$($readV.code) a=$($readA.code)"

# 14) Visitor B isolation
$regB = Invoke-Json POST "$base/customer-service/visitor/register" @{ nickname = 'E2E访客B'; source = 'WEBSITE'; deviceType = 'MOBILE' } $null
$tokenB = $regB.data.token
$sessionB = Invoke-Json POST "$base/customer-service/session/create" @{ source = 'WEBSITE'; deviceType = 'MOBILE' } $tokenB
$sidB = $sessionB.data.id
$isoFail = $false
try {
  Invoke-Json GET "$base/customer-service/messages?sessionId=$sidA&limit=10" $null $tokenB | Out-Null
} catch {
  $isoFail = $_.Exception.Message -match '无权|失败'
}
# Prefer API returning code!=0 rather than HTTP error
try {
  $cross = Invoke-RestMethod -Uri "$base/customer-service/messages?sessionId=$sidA&limit=10" -Headers @{ Authorization = "Bearer $tokenB" }
  Assert-True ($cross.code -ne 0) '访客B不可读取访客A会话(业务码拒绝)' ($cross | ConvertTo-Json -Compress)
} catch {
  Assert-True $true '访客B不可读取访客A会话(HTTP拒绝)' $_.Exception.Message
}

# 15) Admin token cannot call visitor API
try {
  $bad = Invoke-RestMethod -Uri "$base/customer-service/session/current" -Headers @{ Authorization = "Bearer $adminToken" }
  Assert-True ($bad.code -ne 0) '管理端token不能访问访客接口' ($bad | ConvertTo-Json -Compress)
} catch {
  Assert-True $true '管理端token不能访问访客接口(HTTP拒绝)' $_.Exception.Message
}

# 16) Visitor token cannot call admin API
try {
  $bad2 = Invoke-RestMethod -Uri "$base/admin/customer-service/sessions?pageNo=1&pageSize=5" -Headers @{ Authorization = "Bearer $tokenA" }
  Assert-True ($bad2.code -ne 0) '访客token不能访问后台接口' ($bad2 | ConvertTo-Json -Compress)
} catch {
  Assert-True $true '访客token不能访问后台接口(HTTP拒绝)' $_.Exception.Message
}

# 17) Visitor profile
$prof = Invoke-Json GET "$base/admin/customer-service/visitors/$visitorA" $null $adminToken
Assert-True ($prof.code -eq 0 -and $prof.data.id -eq $visitorA) '获取访客资料' ($prof | ConvertTo-Json -Compress)

# 18) Close session A
$closed = Invoke-Json POST "$base/admin/customer-service/sessions/$sidA/close" @{} $adminToken
Assert-True ($closed.code -eq 0 -and $closed.data.status -eq 'CLOSED') '结束会话' ($closed | ConvertTo-Json -Compress)

# 19) Cannot send after close
try {
  $afterClose = Invoke-RestMethod -Uri "$base/customer-service/messages/send" -Method POST -Headers @{ Authorization = "Bearer $tokenA"; 'Content-Type' = 'application/json' } -Body (@{
    sessionId = $sidA
    clientMessageId = ('e2e_closed_' + [guid]::NewGuid().ToString('N'))
    content = '结束后再发'
  } | ConvertTo-Json)
  Assert-True ($afterClose.code -ne 0) '结束后访客不可发消息' ($afterClose | ConvertTo-Json -Compress)
} catch {
  Assert-True $true '结束后访客不可发消息(HTTP拒绝)' $_.Exception.Message
}

# 20) Cursor pagination
$msgs = Invoke-Json GET "$base/admin/customer-service/messages?sessionId=$sidA&limit=2" $null $adminToken
if ($msgs.data.Count -ge 1) {
  $before = $msgs.data[0].id
  $older = Invoke-Json GET "$base/admin/customer-service/messages?sessionId=$sidA&beforeId=$before&limit=20" $null $adminToken
  $ok = $true
  foreach ($m in $older.data) { if ($m.id -ge $before) { $ok = $false } }
  Assert-True ($older.code -eq 0 -and $ok) '历史消息游标分页 beforeId' ("before=$before older=$($older.data.Count)")
} else {
  Assert-True $false '历史消息游标分页 beforeId' 'no messages'
}

# 21) Heartbeat
$hb = Invoke-Json POST "$base/admin/customer-service/agent/heartbeat" @{} $adminToken
Assert-True ($hb.code -eq 0 -and $hb.data.status -eq 'ONLINE') '客服心跳' ($hb | ConvertTo-Json -Compress)

# 22) Accept session B and multi-turn chat
if ($sessionB.data.status -eq 'WAITING') {
  $accB = Invoke-Json POST "$base/admin/customer-service/sessions/$sidB/accept" @{} $adminToken
  Assert-True ($accB.code -eq 0 -and $accB.data.status -eq 'ACTIVE') '接入访客B会话' ($accB | ConvertTo-Json -Compress)
} else {
  Assert-True ($sessionB.data.status -eq 'ACTIVE') '访客B会话已ACTIVE' ($sessionB | ConvertTo-Json -Compress)
}
for ($i = 1; $i -le 5; $i++) {
  $null = Invoke-Json POST "$base/customer-service/messages/send" @{
    sessionId = $sidB
    clientMessageId = ("e2e_b_v_$i_" + [guid]::NewGuid().ToString('N'))
    content = "访客B第${i}条：配件咨询"
  } $tokenB
  $null = Invoke-Json POST "$base/admin/customer-service/messages/send" @{
    sessionId = $sidB
    clientMessageId = ("e2e_b_a_$i_" + [guid]::NewGuid().ToString('N'))
    content = "客服回复B第${i}条：已记录需求"
  } $adminToken
}
$histB = Invoke-Json GET "$base/customer-service/messages?sessionId=$sidB&limit=50" $null $tokenB
Assert-True ($histB.code -eq 0 -and $histB.data.Count -ge 10) '多轮互发后历史完整(>=10)' ("count=$($histB.data.Count)")

# 23) WS endpoint reachable (SockJS info)
try {
  $wsInfo = Invoke-RestMethod -Uri 'http://localhost:8084/ws/customer-service/info' -Method GET
  Assert-True ($null -ne $wsInfo.websocket) 'WebSocket SockJS info 可访问' ($wsInfo | ConvertTo-Json -Compress)
} catch {
  Assert-True $false 'WebSocket SockJS info 可访问' $_.Exception.Message
}

Write-Host ""
Write-Host "=== CS E2E DONE: PASS=$passed FAIL=$failed ===" -ForegroundColor Cyan
$results | ForEach-Object { $_ }
if ($failed -gt 0) { exit 1 } else { exit 0 }
