
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("cashierPrinter", {
  print: (html) => {
    if (typeof html !== "string") {
      return Promise.reject(new Error("محتوى الوصل غير صالح"));
    }

    return ipcRenderer.invoke("cashier:print", html);
  }
});
