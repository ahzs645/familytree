/** What the Media page edits on a record, and how it goes back. */

// Imported trees keep the description under either name; write it back where
// it was found, or clearing it would bring the other one to light.
const descriptionField = (record) => (
  !record?.fields?.description?.value && record?.fields?.userDescription?.value ? 'userDescription' : 'description'
);

export function mediaValues(record) {
  const fields = record?.fields || {};
  return {
    caption: fields.caption?.value || '',
    description: fields.description?.value || fields.userDescription?.value || '',
    url: fields.url?.value || '',
    filename: fields.filename?.value || fields.fileName?.value || '',
  };
}

export function applyMediaValues(record, values) {
  const fields = { ...record.fields };
  const write = (name, value) => {
    if (value) fields[name] = { ...fields[name], value, type: 'STRING' };
    else delete fields[name];
  };
  write('caption', values.caption);
  write(descriptionField(record), values.description);
  if (record.recordType === 'MediaURL' && values.url) write('url', values.url);
  return { ...record, fields };
}
