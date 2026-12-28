// Compare symbol and call sites with a local checkout of the pinned source.
// This test reads C++ text only. It cannot attest to runtime events on a device.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const commit = '8b0d8fe1b973d865904c942c286b3d2a3b9b08e7';
const root = process.argv[2];
if (!root) {
  console.error('用法 node scripts/check-focus.mjs <window_window_manager 源码根目录>');
  console.error('https://github.com/openharmony/window_window_manager/tree/' + commit);
  process.exit(1);
}
const files = {
  js: 'interfaces/kits/napi/window_runtime/window_napi/js_window.cpp',
  client: 'wm/src/window_session_impl.cpp',
  proxy: 'window_scene/session/host/src/zidl/session_proxy.cpp',
  stub: 'window_scene/session/host/src/zidl/session_stub.cpp',
  session: 'window_scene/session/host/src/session.cpp',
  manager: 'window_scene/session_manager/src/scene_session_manager.cpp',
  stageProxy: 'window_scene/session/container/src/zidl/session_stage_proxy.cpp',
  stageStub: 'window_scene/session/container/src/zidl/session_stage_stub.cpp'
};
const checks = [
  ['js', 1367, 'JsWindow::RequestFocus'], ['js', 1371, 'me->OnRequestFocus'],
  ['js', 10606, 'JsWindow::OnRequestFocus'], ['js', 10637, 'SetRequestFocusTask'],
  ['js', 10640, 'NapiAsyncTask::Schedule'], ['js', 10570, 'SetRequestFocusTask'],
  ['js', 10587, 'window->RequestFocusByClient'],
  ['client', 2195, 'WindowSessionImpl::RequestFocusByClient'], ['client', 2207, 'hostSession->RequestFocus'],
  ['proxy', 4226, 'SessionProxy::RequestFocus'], ['proxy', 4245, 'TRANS_ID_REQUEST_FOCUS'],
  ['stub', 302, 'TRANS_ID_REQUEST_FOCUS'], ['stub', 303, 'HandleRequestFocus'],
  ['stub', 2261, 'SessionStub::HandleRequestFocus'], ['stub', 2269, 'RequestFocus(isFocused)'],
  ['session', 4360, 'Session::RequestFocus'], ['session', 4362, 'SessionPermission::IsSystemCalling'],
  ['session', 4366, 'FocusChangeReason::CLIENT_REQUEST'], ['session', 4367, 'NotifyRequestFocusStatusNotifyManager'],
  ['session', 4248, 'Session::NotifyRequestFocusStatusNotifyManager'], ['session', 4253, 'requestFocusStatusNotifyManagerFunc_'],
  ['manager', 11289, 'SceneSessionManager::RegisterRequestFocusStatusNotifyManagerFunc'],
  ['manager', 11295, 'SetRequestFocusStatusNotifyManagerListener'], ['manager', 11297, 'RequestFocusStatus'],
  ['manager', 9501, 'SceneSessionManager::RequestFocusStatus'], ['manager', 9522, 'taskScheduler_->PostAsyncTask'],
  ['manager', 9517, 'RequestSessionFocus'], ['manager', 9652, 'SceneSessionManager::RequestSessionFocus'],
  ['manager', 9662, 'GetFocusGroup'], ['manager', 9667, 'RequestSessionFocusCheck'],
  ['manager', 9673, 'ShiftFocus'], ['manager', 10373, 'SceneSessionManager::ShiftFocus'],
  ['manager', 10382, 'GetFocusedSessionId'], ['manager', 10385, 'focusedSession, false'],
  ['manager', 10395, 'nextSession, true'], ['manager', 10397, 'UpdateHighlightStatus'],
  ['manager', 10425, 'SceneSessionManager::UpdateFocusStatus'], ['manager', 10453, 'SetFocusedSessionId'],
  ['manager', 10458, 'sceneSession->UpdateFocus'], ['session', 4327, 'Session::UpdateFocus'],
  ['manager', 10465, 'NotifyFocusStatus'], ['manager', 10469, 'SceneSessionManager::NotifyFocusStatus'],
  ['manager', 10509, 'sceneSession->NotifyFocusStatus'], ['session', 4342, 'Session::NotifyFocusStatus'],
  ['session', 4355, 'sessionStage_->UpdateFocus'], ['stageProxy', 585, 'SessionStageProxy::UpdateFocus'],
  ['stageProxy', 616, 'TRANS_ID_NOTIFY_FOCUS_CHANGE'], ['stageStub', 118, 'TRANS_ID_NOTIFY_FOCUS_CHANGE'],
  ['stageStub', 119, 'HandleUpdateFocus'], ['stageStub', 482, 'SessionStageStub::HandleUpdateFocus'],
  ['stageStub', 495, 'UpdateFocus(focusNotifyInfo, isFocused)'],
  ['client', 2080, 'WindowSessionImpl::UpdateFocus'], ['client', 2086, 'ProcessUpdateFocus'],
  ['client', 2090, 'WindowSessionImpl::ProcessUpdateFocus'], ['client', 2107, 'notifyTime <= updateFocusTime'],
  ['client', 2115, 'UpdateFocusState'], ['client', 2138, 'WindowSessionImpl::UpdateFocusState'],
  ['client', 2145, 'HiSysEventWrite'], ['client', 2147, 'FOCUS_WINDOW'], ['client', 2153, 'NotifyAfterFocused'],
  ['client', 6605, 'WindowSessionImpl::NotifyAfterFocused'], ['client', 6609, 'NotifyUIContentFocusStatus'],
  ['client', 6575, 'WindowSessionImpl::NotifyUIContentFocusStatus'],
  ['client', 6578, 'CALL_UI_CONTENT(UnFocus)'], ['client', 6581, 'CALL_UI_CONTENT(Focus)']
];
const source = {};
for (const [id, path] of Object.entries(files)) {
  source[id] = (await readFile(join(root, path), 'utf8')).split(/\r?\n/);
}
for (const [id, line, symbol] of checks) {
  assert.ok(source[id][line - 1]?.includes(symbol), files[id] + ':' + line + '#' + symbol);
}
console.log(JSON.stringify({ passed: true, method: 'static-symbol-check', referenceCommit: commit,
  fileCount: Object.keys(files).length, checkCount: checks.length, files, checks }, null, 2));
