# For quick setup file https://drive.google.com/drive/folders/1t5ZW4krbqdx9CIgmD7A4QnA6NgrKQksZ?usp=sharing
# Setup & Installation

### 1. Install Node.js

Install one of the following Node.js versions:

- Node.js v22
- Node.js v24
- Node.js v26

### 2. Open the Terminal

Open a terminal (PowerShell) inside the project folder containing `main.js` and other project files.

### 3. Install Dependencies

Run the following commands in order:

```powershell
npm install
```

Remove the existing Electron distribution:

```powershell
Remove-Item -Recurse -Force node_modules\electron\dist -ErrorAction SilentlyContinue
```

Reinstall Electron using Node.js v22:

```powershell
npx -y node@22 node_modules/electron/install.js
```

### 4. Start the Application

```powershell
npm start
```

### Enjoy!!! :P
