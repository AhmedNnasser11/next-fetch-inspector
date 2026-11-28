async function save(formData: FormData) {
  'use server'
  await fetch('http://127.0.0.1:4555/save', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ title: formData.get('title') }),
  })
}
export default function Page() {
  return <form action={save}><input name="title" /><button>Save</button></form>
}
