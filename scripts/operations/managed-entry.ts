process.on('message', (message: unknown) => {
  if (
    message &&
    typeof message === 'object' &&
    'command' in message &&
    message.command === 'pommier-graceful-stop'
  ) {
    process.emit('SIGTERM');
    process.disconnect?.();
  }
});
await import(new URL('../start.mjs', import.meta.url).href);
