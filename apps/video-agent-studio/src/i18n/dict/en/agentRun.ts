// EN dictionary: agent-run lifecycle messages (pause, recovery, re-check, save failures). key = Chinese original text.
export default {
  '上次任务暂停，发送消息继续。也可以先结束任务，再开始新任务。':
    'The last task is paused. Send a message to continue, or end the task and start a new one.',
  '暂停状态保存失败，恢复凭据已保留。请刷新后重试。':
    'Could not save the paused state; the recovery credentials were kept. Refresh and try again.',
  '无法更新上次未发送的继续指令。':
    'Could not update the continuation instruction that was not sent last time.',
  '上次继续指令过长，尚未发送：':
    'The last continuation instruction was too long and has not been sent:',
  '上一条继续指令尚未确认，请重发该指令，或刷新核对后再发送新消息。':
    'The previous continuation instruction is not confirmed yet. Resend it, or refresh to re-check before sending a new message.',
  '继续指令（含引用）超过 {max} 字符，请缩短文字或减少引用后重发。':
    'The continuation instruction (including references) is over {max} characters. Shorten the text or reduce references, then resend.',
  '继续任务尚未获准：{reason}':
    'The server has not approved continuing the task: {reason}',
  '本次消息尚未发送，已保留原文，可复制并在恢复后重新发送：':
    'This message has not been sent. Your text is kept below; copy it and resend after recovery:',
  '该任务正在等待核对，消息尚未发送。':
    'This task is waiting to be re-checked; your message has not been sent.',
  '上一条继续指令已确认，正在恢复任务。':
    'The previous continuation instruction was confirmed and the task is being recovered.',
  '正在核对并恢复上次任务的状态。':
    'Re-checking and restoring the state of the last task.',
  '服务端任务已由另一个页面接管，本页不会重复执行。':
    'Another page has taken over this server task; this page will not run it again.',
  '上次编辑仍无法核对，请重新核对或结束任务。':
    'The last edit still cannot be verified. Re-check it or end the task.',
  '服务端任务停止失败：{reason}':
    'Failed to stop the server task: {reason}',
  '收到结束标记 STOP.':
    'Received the STOP marker.',
  '工具调用失败。':
    'A tool call failed.',
  '需要用户确认。':
    'User confirmation is required.',
  '达到迭代上限。':
    'Reached the iteration limit.',
  '本轮没有新的工具调用。':
    'No new tool calls this round.',
  'Ralph 循环 {iteration}/{max}：自动继续下一步。':
    'Ralph loop {iteration}/{max}: continuing to the next step automatically.',
  'Ralph 循环已停止：{reason}':
    'Ralph loop stopped: {reason}',
  'Ralph 循环已挂起：等待用户回答后自动继续。':
    'Ralph loop paused: it will continue automatically after you answer.',
  'Ralph 循环已恢复：已自动继续 {iteration}/{max} 次。':
    'Ralph loop resumed: continued automatically {iteration}/{max} times.',
  'Agent 已停止，但素材池改动提交失败：{summary}':
    'The Agent stopped, but committing the media pool changes failed: {summary}',
  'Agent 已完成运行，但本次编辑未被记录为可应用的操作（提案为空），时间线未改动。请重试，或打开运行检查器查看详情。':
    'The Agent finished its run, but this edit was not recorded as an applicable operation (the proposal is empty), so the timeline is unchanged. Retry, or open the Run Inspector for details.',
  'Agent 已停止，但提案生成失败，编辑未应用：{summary}':
    'The Agent stopped, but generating the proposal failed and the edit was not applied: {summary}',
  'Agent 修改前':
    'Before Agent changes',
  '无法确认上一次编辑是否已生效，已暂停后续写入。':
    'Could not confirm whether the last edit took effect; further writes are paused.',
  '任务已结束，完整回复或继续指令的接收凭据尚不可核对。历史与草稿已保留，请重新核对或结束任务。':
    'The task has ended, but the receipt for the full reply or continuation instruction cannot be verified yet. History and drafts were kept; re-check or end the task.',
  '服务端暂未允许恢复该任务：{reason}':
    'The server does not allow resuming this task yet: {reason}',
  '核对完成，已获得服务端确认并恢复任务。':
    'Re-check complete. The server confirmed and the task was resumed.',
  '上次输出已中断。':
    'The previous output was interrupted.',
  '已按服务端显示基线恢复。':
    'Restored from the server display baseline.',
  '服务端任务事件已超出可恢复窗口。':
    'The server task events are beyond the recoverable window.',
  '服务端事件已超出可恢复窗口，已按服务端的显示基线恢复。':
    'Server events are beyond the recoverable window; restored from the server display baseline.',
  '本地记录的事件位置超过了服务端水位，已按服务端显示基线恢复。':
    'The locally recorded event position is ahead of the server\'s high-water mark; restored from the server display baseline.',
  '服务端运行仅支持已配置的 API / Codex / Copilot / Claude Code 模型。':
    'Server runs only support configured API / Codex / Copilot / Claude Code models.',
  '服务端任务未能启动：{reason}':
    'The server task failed to start: {reason}',
  '服务端任务记录已不存在（编辑器服务可能已重启）':
    'The server task record no longer exists (the editor service may have restarted).',
  '之前的服务端任务已安全中断并清除恢复状态。':
    'The previous server task was safely interrupted and its recovery state was cleared.',
  '传输清理警告：{warning}':
    'Transport cleanup warning: {warning}',
  '服务端任务无法安全恢复，恢复凭据已保留：{reason}':
    'The server task cannot be recovered safely; the recovery credentials were kept: {reason}',
  '工具 {name} 的参数与已记录的操作不一致，无法确认哪一次已生效。':
    'The arguments of tool {name} do not match the recorded operation, so it cannot be confirmed which one took effect.',
  '工具 {name} 的草稿编辑缺少落地标记，无法确认当前工程是否仍处于可安全重放的基线。':
    'The draft edit of tool {name} has no landing marker, so it cannot be confirmed that the project is still at a baseline that is safe to replay.',
  '工具 {name} 标记为已落地，但服务端没有收到结果。':
    'Tool {name} was marked as landed, but the server did not receive a result.',
  '工具 {name} 声称改动已落地，但没有可核对的项目版本。':
    'Tool {name} claims its change landed, but there is no project version to check against.',
  '工具 {name} 落地后工程又被修改过，无法判断改动是否仍然生效。':
    'The project was modified again after tool {name} landed, so it cannot be determined whether the change still applies.',
  '工具 {name} 已取得执行权限，但还没有可补交的结果。':
    'Tool {name} was granted execution but has no result to submit yet.',
  '核对完成：仍有操作无法确认是否生效。':
    'Re-check complete: some operations still cannot be confirmed as applied.',
  '需要继续等待可验证结果，或结束该任务。':
    'Keep waiting for a verifiable result, or end the task.',
  '核对完成：已有工具结果可以补交，尚需服务端确认。':
    'Re-check complete: existing tool results can be submitted and still need server confirmation.',
  '核对完成：现有证据足以确认上次操作已结束，可以继续。':
    'Re-check complete: the evidence confirms the last operation finished, so you can continue.',
  '补交工具结果失败：HTTP {status}':
    'Failed to submit the tool result: HTTP {status}',
  '无法创建修改前版本，Agent 改动未应用。请检查本地存储后重试。':
    'Could not create the before-change version, so the Agent changes were not applied. Check local storage and try again.',
  '无法保存工程，Agent 改动未应用。请检查本地存储后重试。':
    'Could not save the project, so the Agent changes were not applied. Check local storage and try again.',
  'Agent 已停止，但无法恢复工程存储。请重新打开工程并检查内容。':
    'The Agent stopped, but project storage could not be restored. Reopen the project and check its contents.',
  '保存期间工程持续发生其他修改，Agent 改动暂未应用；请稍后重试。':
    'The project kept changing while saving, so the Agent changes were not applied yet; try again later.',
  '生成期间工程发生了其他修改；素材已保存到媒体池，请重新发送落轨请求。':
    'The project was modified during generation; the media was saved to the media pool. Resend the request to place it on the timeline.',
  'Agent 修改（进行中）':
    'Agent changes (in progress)',
  '无法确认对 {targets} 的编辑是否已生效，已暂停后续写入。':
    'Could not confirm whether the edit to {targets} took effect; further writes are paused.',
  '目标片段':
    'the target clips',
} as Record<string, string>;
