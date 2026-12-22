# Papaya: קולקציה והזמנות

מערכת אחת לכל העונה: הצוות מדרג את הקולקציה, מנהל הרכש מחליט מה נכנס ובאיזו כמות, והזכיינים מזמינים רק מתוך מה שאושר.

## איך עונה עובדת

| שלב | מי | מה קורה |
|---|---|---|
| 1. דירוג | צוות | כל אחד מדרג כל דגם מ-1 עד 4. החנויות עוד לא רואות כלום |
| 2. החלטות רכש | מנהל | לכל דגם מוצגת המלצת הצוות. המנהל מאשר אותה או משנה, וקובע כמה קרטונים מומלצים לחנות |
| 3. הזמנות זכיינים | חנויות | רואות רק דגמים שאושרו, עם הכמות המומלצת, ומחליטות על כל דגם לפני השליחה |
| 4. סיכום רכש | מנהל | ריכוז קרטונים וזוגות לכל דגם מכל החנויות, והורדה ל-Excel |

המנהל עובר בין השלבים במסך "העונה". אפשר לחזור שלב אחורה בלי לאבד נתונים.

**סולם אחד לכל המערכת:** 1 לא להביא · 2 להביא, בלי השלמות · 3 דגם טוב · 4 דגם מצוין. ברמות 2 עד 4 הדגם נכנס לקולקציה, והכמות המומלצת לחנות היא 1, 2 או 4 קרטונים (ניתן לשינוי בהגדרות העונה ובכל דגם בנפרד).

**המלצת הצוות** היא ממוצע הדירוגים, מעוגל לרמה הקרובה. אפשר לחשב אותה מכל המדרגים, רק מבעלי שם, רק מאנונימיים, או מבחירה ידנית.

**דגם נפתח להזמנה** כשהוא פעיל, הוחלט להביא אותו, ומוגדר לו מספר זוגות בקרטון.

## כניסה

מסך כניסה אחד לכולם (`/`):

- **צוות:** שם בלבד, או דירוג אנונימי.
- **מנהל:** שם מתוך `ADMIN_USERNAMES` ובנוסף הקוד `ADMIN_CODE`. בסביבת production כניסת מנהל חסומה עד שמגדירים קוד.
- **חנות:** בחירת החנות והקוד שהמנהל קבע לה.

8 ניסיונות שגויים נועלים את הכניסה ל-15 דקות. קודי החנויות ואסימוני הכניסה נשמרים כ-hash בלבד.

## קטלוג ותמונות

ייבוא אחד (Excel או CSV) מזהה שני סוגי קבצים:

- **כרטיס פריט מ-Priority:** שורה לכל מידה. השורות מקובצות לפי דגם-צבע, ופריטי מרכז ושורות סיכום מדולגים.
- **רשימה פשוטה:** שורה לכל דגם, למשל `sku,name,brand,category,notes`.

ייבוא חוזר מעדכן דגמים קיימים. תא ריק לא מוחק מידע, ודירוגים והחלטות לא משתנים.

תמונות (קבצים, תיקייה או ZIP בכל גודל) משויכות לפי שם הקובץ: `272338-35.jpg`. סימון B או S בין הדגם לצבע לא מפריע. תמונה נוספת: `272338-35_2.jpg`. מה שלא זוהה מחכה לשיוך ידני, או משויך מעצמו כשהדגם מיובא.

## טכנולוגיה

Next.js 16 (App Router, TypeScript), Tailwind CSS v4, SQLite (`better-sqlite3`). התמונות נשמרות בדיסק ומוגשות רק למחוברים.

```
src/
  app/
    page.tsx        כניסה
    rate/           דירוג (צוות)
    shop/           הזמנה (חנות)
    admin/          העונה, items, photos, decisions, stores, orders
    api/            API לפי אותה חלוקה
  components/ui.tsx רכיבי העיצוב המשותפים
  lib/
    db.ts           סכמה ושדרוג
    auth.ts         כניסה ו-session לכל התפקידים
    season.ts       שלבי העונה, ומה נפתח להזמנה
    levels.ts       הסולם וחישוב ההמלצה
    catalog.ts      שמירת דגמים והתאמת תמונות
    spreadsheet.ts  קריאה וכתיבה של Excel/CSV
```

## שדרוג ממסד נתונים קיים

מסד נתונים של RateIt משתדרג לבד בהפעלה הראשונה: דגמים, תמונות, מדרגים ודירוגים נשמרים, והעונה מתחילה בשלב הדירוג. מדרגים מחוברים נשארים מחוברים, ומנהלים צריכים להיכנס מחדש עם הקוד. נתונים ממערכת ההזמנות הישנה (Cloudflare D1) לא עוברים אוטומטית: מייבאים שוב את הקטלוג ומגדירים את החנויות.

## הרצה מקומית

```bash
npm install
cp .env.example .env.local   # ולערוך ADMIN_USERNAMES ו-ADMIN_CODE
npm run dev
```

האפליקציה תרוץ על http://localhost:3000

## הרצה עם Docker

```bash
cp .env.example .env   # ולהגדיר בו ADMIN_CODE
docker compose up -d --build
```

הנתונים (DB + תמונות) נשמרים ב-volume בשם `rateit_data`, כך שהם שורדים restart/rebuild.

## פריסה על שרת (Proxmox / VM / כל שרת עם Docker) + Cloudflare Tunnel

הדרך המומלצת (ברירת מחדל): **cloudflared כשירות מערכת native** (לא container) שמתחבר ל-`localhost:3000`. הפורט של האפליקציה נשאר קשור ל-`127.0.0.1` בלבד — שום דבר לא נחשף ברשת מלבד דרך הטאנל.

```bash
# על השרת (למשל VM/LXC ב-Proxmox), עם Docker + docker compose מותקנים מראש:
git clone <repo-url> rateit && cd rateit
./scripts/deploy-proxmox.sh
```

הסקריפט (`scripts/deploy-proxmox.sh`) עושה הכל אוטומטית:
1. מתקין `cloudflared` (apt repo של Cloudflare) אם חסר
2. `cloudflared tunnel login` — **הצעד היחיד שדורש אינטראקציה**: נפתח קישור, מאשרים בדפדפן מול חשבון ה-Cloudflare ובוחרים את הדומיין `guyleibo.tech`
3. יוצר טאנל בשם `rateit` (אם לא קיים כבר)
4. כותב `/etc/cloudflared/config.yml` עם ingress rule ל-`rateit.guyleibo.tech` → `http://localhost:3000`
5. `cloudflared tunnel route dns` — יוצר את רשומת ה-DNS אוטומטית
6. מתקין את `cloudflared` כ-systemd service (עולה אוטומטית אחרי reboot)
7. יוצר `.env` מ-`.env.example` (עם `ADMIN_USERNAMES=arik_admin`, `NEXT_PUBLIC_GA_MEASUREMENT_ID=G-4CHYG42M2R`) אם לא קיים, ומייצר `ADMIN_CODE` אם חסר
8. `docker compose up -d --build` — מרים את האפליקציה

בסיום: האפליקציה זמינה ב-**https://rateit.guyleibo.tech**

אפשר להריץ את הסקריפט שוב בבטחה (idempotent) — הוא מדלג על שלבים שכבר בוצעו.

### חלופה: cloudflared כ-container

אם עדיף טאנל בתוך Docker במקום systemd service, יש שירות `cloudflared` מוכן ב-`docker-compose.yml` תחת profile נפרד (לא עולה כברירת מחדל):
1. ב-Cloudflare Zero Trust Dashboard: Networks → Tunnels → Create a tunnel → Cloudflared → Docker, מעתיקים את ה-`--token`
2. שמים ב-`.env` בתור `CLOUDFLARE_TUNNEL_TOKEN`
3. בלשונית Public Hostname של הטאנל: Service = `http://rateit:3000` (שם השירות ברשת ה-Docker, לא localhost)
4. `docker compose --profile docker-tunnel up -d --build`

## משתני סביבה

| משתנה | ברירת מחדל | תיאור |
|---|---|---|
| `PORT` | `3000` | פורט השרת |
| `DATA_DIR` | `./data` | תיקייה לקובץ ה-DB ולתמונות שהועלו |
| `ADMIN_USERNAMES` | (ריק) | רשימת שמות משתמש (מופרדים בפסיק, לא תלוי רישיות) שמקבלים הרשאת מנהל אוטומטית בכניסה |
| `ADMIN_CODE` | (ריק) | הקוד שמנהל מקליד בנוסף לשם. חובה ב-production |
| `NEXT_PUBLIC_GA_MEASUREMENT_ID` | (ריק) | מזהה Google Analytics 4 (`G-XXXXXXXXXX`). נטמע בזמן build — שינוי דורש `docker compose build` מחדש |
| `CLOUDFLARE_TUNNEL_TOKEN` | (ריק) | טוקן החיבור של ה-Tunnel מ-Cloudflare Zero Trust, לשירות ה-`cloudflared` |
