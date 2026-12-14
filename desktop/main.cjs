
const { app, BrowserWindow, ipcMain } = require("electron");

const ADMIN_URL = "https://dub-burger-1ebg.vercel.app/admin";

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1366,
    height: 768,
    fullscreen: true,
    autoHideMenuBar: true,
    backgroundColor: "#111111",
    title: "DUB BURGER - Cashier",

    webPreferences: {
      preload: require("path").join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.loadURL(ADMIN_URL);

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  ipcMain.handle("cashier:print", async (event, html) => {
    if (typeof html !== "string" || html.length > 100000) {
      throw new Error("محتوى الوصل غير صالح");
    }

    const printWindow = new BrowserWindow({
      show: false,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true
      }
    });

    try {
      await printWindow.loadURL(
        "data:text/html;charset=utf-8," + encodeURIComponent(html)
      );

      return await new Promise((resolve, reject) => {
        printWindow.webContents.print(
          {
            silent: true,
            printBackground: true
          },
          (success, failureReason) => {
            if (success) {
              resolve({ success: true });
            } else {
              reject(new Error(failureReason || "فشلت الطباعة"));
            }
          }
        );
      });
    } finally {
      if (!printWindow.isDestroyed()) {
        printWindow.close();
      }
    }
  });

  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
