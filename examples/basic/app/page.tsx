const API = 'http://127.0.0.1:4555'

export default async function Page() {
  const res = await fetch(`${API}/users?api_key=SECRET123`, {
    headers: { Authorization: 'Bearer my-token', accept: 'application/json' },
    next: { revalidate: 30, tags: ['users'] },
  })
  const users = await res.json()
  return <pre>{JSON.stringify(users)}</pre>
}
