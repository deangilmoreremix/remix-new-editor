// The way out of a finished audit into the SmartVideo studios that framed this page. It only ever talks to the window that framed it, and only to an origin
// the operator listed (the <meta name="sr-host-origins"> the pod wrote from frameAncestors), never to '*'. The host answers a "hello" with the actions it
// supports; actions it does not list are never offered. The record is fetched from the pod (built from the saved audit), not assembled here.
(function (root) {
  'use strict';
  var KNOWN = ['practice', 'thumbnail', 'video-page', 'personalize', 'outreach'];
  var meta = root.document && root.document.querySelector('meta[name="sr-host-origins"]');
  var origins = meta && meta.content ? meta.content.split(/\s+/).filter(Boolean) : [];
  var hostOrigin = '';
  var supported = [];
  var inFrame = root.parent && root.parent !== root;

  function onMessage(e) {
    if (!inFrame || e.source !== root.parent || origins.indexOf(e.origin) < 0) return;
    var d = e.data;
    if (!d || d.type !== 'smartreports:host' || d.v !== 1 || !Array.isArray(d.actions)) return;
    hostOrigin = e.origin;
    supported = d.actions.filter(function (a) { return KNOWN.indexOf(a) >= 0; });
    root.dispatchEvent(new root.CustomEvent('sr-host-actions'));
  }
  if (root.addEventListener) root.addEventListener('message', onMessage);

  /** Asks the framing window which actions it supports. Carries no data. */
  function hello() {
    if (!inFrame) return;
    origins.forEach(function (o) { try { root.parent.postMessage({ type: 'smartreports:hello', v: 1 }, o); } catch (e) { /* that origin is not the parent */ } });
  }
  /** Posts one action with its record to the host that announced it. Returns false when there is nothing to send it to. */
  function send(action, payload) {
    if (!hostOrigin || supported.indexOf(action) < 0) return false;
    root.parent.postMessage({ type: 'smartreports:handoff', v: 1, action: action, payload: payload }, hostOrigin);
    return true;
  }
  root.SRHandoff = { hello: hello, send: send, supported: function () { return supported.slice(); }, inFrame: function () { return Boolean(inFrame); } };
  hello();
})(typeof window !== 'undefined' ? window : this);
