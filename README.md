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


Preview:
<img width="466" height="744" alt="image" src="https://github.com/user-attachments/assets/7f76dd51-c99a-45c2-822d-cdbc2d087032" />

<img width="457" height="707" alt="image" src="https://github.com/user-attachments/assets/74afe6b6-2f67-4c83-bf25-deac15778055" />

<img width="1083" height="810" alt="image" src="https://github.com/user-attachments/assets/1ad2183f-32fa-4d82-8849-8a4587171c1b" />
