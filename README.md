# 📋 Liketre

App tipo Trello para organizar proyectos con **tableros**, **listas** y **tarjetas** arrastrables. 100% web estática — se puede publicar en cualquier servicio y funciona también sin conexión.

## ✨ Funciones

- Crea varios tableros (uno por proyecto)
- Listas personalizables (Por hacer / En progreso / Hecho o las que quieras)
- Tarjetas con **título, descripción, etiquetas de color, fecha límite y estado**
- **Arrastrar y soltar** tarjetas entre listas
- **Exportar / importar** tableros en JSON (útil para compartir vía OneDrive, email, etc.)
- Dos modos de funcionamiento:
  - **Local:** funciona al instante, guarda en el navegador (`localStorage`). Sin instalación.
  - **Nube (opcional):** login con Google + sincronización en tiempo real entre varios usuarios con Firebase.

## 🚀 Cómo abrirla (modo local, rápido)

Para probarla en tu equipo:

```bash
# desde la carpeta del proyecto
python3 -m http.server 8080
# luego abre http://localhost:8080
```

O simplemente abre `index.html` en el navegador (algunas funciones requieren servidor HTTP por CORS).

---

## ☁️ Cómo ponerla en la nube

### Opción A — GitHub Pages (recomendado, gratis, URL pública)

1. Sube este repositorio a GitHub (ya está).
2. En el repo, ve a **Settings → Pages**.
3. En **Branch** elige `claude/trello-project-app-Y9ESv` (o la rama que uses) y carpeta `/ (root)`.
4. GitHub te dará una URL tipo `https://tu-usuario.github.io/Liketreapp/`.
5. Compártela con tu equipo. Todos pueden abrirla sin instalar nada.

### Opción B — Netlify / Vercel (gratis, arrastrar y soltar)

1. Ve a [netlify.com/drop](https://app.netlify.com/drop) o [vercel.com](https://vercel.com).
2. Arrastra la carpeta del proyecto.
3. Te dan URL pública en segundos.

### Opción C — OneDrive

OneDrive **no ejecuta HTML como web** (solo muestra archivos). Tienes dos alternativas:

1. **Como archivos compartidos:** sube la carpeta a OneDrive y comparte el enlace para que cada persona la descargue y abra `index.html` localmente. Cada uno tendrá su copia (sin sincronizar entre personas).
2. **Para compartir tableros vía OneDrive:** cada usuario usa la app en modo local y luego **exporta** el JSON (`⬇ Exportar`). Ese archivo se sube a la carpeta compartida de OneDrive y los demás lo **importan** (`⬆ Importar`).

Si quieres sincronización real en vivo entre varios usuarios, usa el **modo nube** (abajo).

---

## 🔐 Activar modo nube (login + sincro en vivo) con Firebase — gratis

Con esto, varios usuarios pueden iniciar sesión con Google y editar **el mismo tablero** a la vez. Firebase tiene una capa gratuita más que suficiente para equipos pequeños/medianos.

### 1. Crear proyecto Firebase

1. Ve a [console.firebase.google.com](https://console.firebase.google.com) y pulsa **Añadir proyecto**.
2. Dale un nombre (p. ej. `liketre`) y sigue los pasos.

### 2. Activar autenticación con Google

1. En tu proyecto Firebase, ve a **Authentication → Sign-in method**.
2. Activa el proveedor **Google**.

### 3. Crear una base de datos Firestore

1. Ve a **Firestore Database → Crear base de datos**.
2. Elige modo producción y la ubicación más cercana.
3. Ve a la pestaña **Reglas** y reemplaza por:

   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /liketre_boards/{userId} {
         allow read, write: if request.auth != null && request.auth.uid == userId;
       }
     }
   }
   ```
   Publica las reglas.

### 4. Obtener la configuración web

1. En Firebase: icono de engranaje → **Project settings → General**.
2. Abajo, en "Tus apps", pulsa el icono `</>` (web) y registra una app.
3. Copia el objeto `firebaseConfig` que te muestra.

### 5. Pegarla en el proyecto

Abre `js/firebase-config.js` y rellena los valores:

```js
window.FIREBASE_CONFIG = {
  apiKey: "AIza...",
  authDomain: "liketre.firebaseapp.com",
  projectId: "liketre",
  storageBucket: "liketre.appspot.com",
  messagingSenderId: "123...",
  appId: "1:123..."
};
```

### 6. Autorizar el dominio

En Firebase → **Authentication → Settings → Authorized domains**, añade el dominio donde publicas la app (p. ej. `tu-usuario.github.io`).

### 7. Listo

Al abrir la app verás el botón **"Continuar con Google"**. Cada usuario que inicie sesión tendrá sus tableros sincronizados en su cuenta.

> Nota: las reglas de arriba hacen que cada usuario tenga sus propios tableros. Si quieres **colaboración entre varios usuarios sobre los mismos tableros** (por ejemplo, un equipo), hay que ajustar el modelo: un documento compartido por "workspace" con una lista de uids autorizados. Puedo ampliarlo si lo necesitas — dímelo.

---

## 📁 Estructura

```
/
├── index.html          # UI principal
├── css/
│   └── style.css       # Estilos tipo Trello
├── js/
│   ├── app.js          # Lógica de tableros, listas, tarjetas, DnD
│   ├── storage.js      # Adaptador local / Firebase
│   └── firebase-config.js  # Configuración (vacía por defecto)
└── README.md
```

## ⌨️ Atajos

- `Enter` al escribir tarjeta → añadir
- `Esc` → cancelar / cerrar modal
- Click en cualquier tarjeta → abrir detalle (descripción, etiquetas, fecha, eliminar)
- Arrastra tarjetas entre listas para cambiarlas de estado

## 🛠 ¿Qué falta o se puede añadir?

- Colaboración en tiempo real sobre un mismo tablero (multi-usuario sobre un documento compartido)
- Adjuntos / imágenes
- Checklists dentro de tarjetas
- Comentarios
- Búsqueda global

Dime y lo añadimos.
