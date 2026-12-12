import "dotenv/config";
import { createApp } from "./src/http/create-app.js";
import routes from "./src/routes/index.js";
const app = createApp({ name: "bengal", routes });
if (process.env.NODE_ENV !== "test") {
  const port = Number(process.env.PORT || 3005);
  app.listen(port, () => console.log(`ERP listening on port ${port}`));
}
export default app;


