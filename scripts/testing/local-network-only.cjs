// Test/build child preload. Never forward provider configuration to these children.
/* eslint-disable @typescript-eslint/no-require-imports -- Node --require preload is deliberately CommonJS. */
const net = require("node:net"),
  dns = require("node:dns");
const local = (h) =>
  h === "localhost" || h === "::1" || h === "[::1]" || h === "127.0.0.1";
const deny = () => {
  throw Error("EXTERNAL_NETWORK_BLOCKED");
};
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const o = Array.isArray(args[0]) ? args[0][0] : args[0];
  if (o && typeof o === "object") {
    if (o.path) {
      if (!String(o.path).startsWith("\\\\.\\pipe\\")) deny();
    } else if (!local(String(o.host ?? o.hostname ?? "localhost"))) deny();
  } else if (typeof o === "number") {
    if (!local(typeof args[1] === "string" ? args[1] : "localhost")) deny();
  } else if (typeof o === "string" && !o.startsWith("\\\\.\\pipe\\")) deny();
  return connect.apply(this, args);
};
const lookup = dns.lookup;
dns.lookup = function (host, ...args) {
  if (!local(String(host))) deny();
  return lookup.call(this, host, ...args);
};
const originalFetch = globalThis.fetch;
globalThis.fetch = function (input, init) {
  const u = new URL(
    typeof input === "string" || input instanceof URL ? input : input.url,
  );
  if (!local(u.hostname)) deny();
  return originalFetch(input, init);
};
