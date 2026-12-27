import { app } from './app.js';

const port = Number.parseInt(process.env.PORT ?? '4000', 10);

app.listen(port, () => {
  process.stdout.write(`PinDrop API listening on ${port}\n`);
});
