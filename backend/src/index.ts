import * as dotenv from 'dotenv';
dotenv.config();

import { createApp } from './app';

const PORT = Number(process.env.PORT) || 5000;

createApp().listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
