# IMPORTANT — Fix the WELLCOME business workspace error

You only need to run this SQL once in your Supabase project.

## What to do on your phone

1. Open the WELLCOME project in SPCK.
2. In the file list, open the `supabase` folder.
3. Tap `fix-business-rls.sql`.
4. The file contains SQL text. Select all of it and copy it.
   - If SPCK shows a three-dot menu, use **Select all**, then **Copy**.
   - Do not copy the filename; copy the code inside the file.
5. Switch to your browser and open the Supabase dashboard for WELLCOME.
6. Tap **SQL Editor** in the left/menu navigation.
7. Tap **New query**.
8. Tap inside the empty SQL editor and paste the code you copied.
9. Tap **Run**.
10. Wait for the result. A successful run should show `Success. No rows returned`.

## Then return to WELLCOME

1. Return to SPCK and reload `index.html`.
2. Choose **Sign in**, not Create account.
3. Sign in using the new email and password you already registered.
4. When asked for your business name, enter it and continue.

Do NOT create another Supabase account. Do NOT rerun the original `schema.sql`. This repair script is separate and safe to run once; it does not delete existing data.

If the SQL Editor displays an error, copy the exact error text and send it before trying anything else.
