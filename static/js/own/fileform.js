'use strict';

const form = document.getElementById('editForm');
const fields = form.querySelector('fieldset');
const code = document.getElementById('code');
const src = document.getElementById('src');
const save = document.getElementById('save');
const resetButton = document.getElementById('cancel');
const remove = document.getElementById('delete');
const message = document.getElementById('status');
let exists = form.dataset.exists === 'true';

function refresh() {
  const renamed = code.value !== code.defaultValue;
  const changed = renamed || src.value !== src.defaultValue;
  const newTag = !exists || renamed;
  save.disabled = !code.value.trim() || !changed || (newTag && !src.value.trim());
  resetButton.disabled = !changed;
  remove.hidden = !exists;
  remove.disabled = newTag;
}

async function write(deleting) {
  if (fields.disabled) return;
  const tag = code.value;
  if (deleting && !window.confirm(`Delete “${tag}”?`)) return;

  fields.disabled = true;
  message.textContent = '';
  try {
    const response = await fetch(deleting ? 'rpc/tag_del' : 'rpc/tag_set', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(deleting ? {code: tag} : {code: tag, data: src.value})
    });
    if (!response.ok) {
      message.textContent = response.status === 413 ? 'File too large.' : `Request failed (HTTP ${response.status}).`;
      return;
    }
    const result = await response.json();
    if (typeof result !== 'boolean') throw new Error('Unexpected RPC response');
    if (deleting) {
      if (result) window.location.assign('./');
      else message.textContent = 'File was not found.';
      return;
    }

    // tag_set returns false on a successful update.
    exists = true;
    code.defaultValue = tag;
    src.defaultValue = src.value;
    history.replaceState(null, '', '?' + new URLSearchParams({code: tag}));
    message.textContent = 'Saved.';
  } catch {
    message.textContent = 'Could not confirm the change. Check the file before retrying.';
  } finally {
    fields.disabled = false;
    refresh();
  }
}

form.addEventListener('submit', event => {
  event.preventDefault();
  if (save.disabled) return;
  if (!src.value.trim() && !window.confirm(`Clear the contents of “${code.value}”?`)) return;
  write(false);
});
form.addEventListener('input', () => {
  message.textContent = '';
  refresh();
});
resetButton.addEventListener('click', () => {
  form.reset();
  message.textContent = '';
  refresh();
});
remove.addEventListener('click', () => write(true));
refresh();
