import { pool } from './models'
async function view() {
  const counts = await pool.query(
    "SELECT (SELECT count(*)::int FROM drivedoc.incidents WHERE status NOT IN ('cancelled','resolved','unavailable')) AS \"openConversations\",count(*)::int AS messages FROM drivedoc.messages",
  )
  console.log(counts.rows[0])
  if (process.argv.includes('--senders'))
    console.log(
      (await pool.query('SELECT DISTINCT sender FROM drivedoc.messages')).rows.map((r) => r.sender),
    )
}
view().finally(() => pool.end())
