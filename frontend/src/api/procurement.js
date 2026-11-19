const API_URL = '/api/v1';

async function request(url, options = {}) {
  const response = await fetch(`${API_URL}${url}`, options);

  if (response.status === 204) {
    return null;
  }

  let data = null;

  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    let message = `Ошибка сервера: ${response.status}`;

    if (data) {
      if (typeof data === 'string') {
        message = data;
      } else if (data.error) {
        message = data.error;
      } else if (data.detail) {
        message = data.detail;
      } else if (data.message) {
        message = data.message;
      } else if (data.errors) {
        message = JSON.stringify(data.errors, null, 2);
      } else {
        message = Object.entries(data)
          .map(([key, value]) => {
            const description = Array.isArray(value)
              ? value.join(', ')
              : typeof value === 'object'
                ? JSON.stringify(value)
                : value;

            return `${key}: ${description}`;
          })
          .join('\n');
      }
    }

    throw new Error(message);
  }

  return data;
}

export const procurementApi = {
  // Получение списка импортов
  getImports(params = {}) {
    const query = new URLSearchParams();

    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        query.set(key, String(value));
      }
    });

    const suffix = query.toString() ? `?${query}` : '';

    return request(`/imports/${suffix}`);
  },

  // Загрузка Excel-файла
  uploadFile(file) {
    const formData = new FormData();
    formData.append('file', file);

    return request('/imports/upload/', {
      method: 'POST',
      body: formData,
    });
  },

  // Получение предпросмотра листа
  getPreview(uploadId, sheetName = '') {
    const query = new URLSearchParams();

    if (sheetName) {
      query.set('sheet', sheetName);
    }

    const suffix = query.toString() ? `?${query}` : '';

    return request(`/imports/${uploadId}/preview/${suffix}`);
  },

  // Подтверждение импорта
  commitImport(uploadId, data) {
    return request(`/imports/${uploadId}/commit/`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(data),
    });
  },

  // Получение строк импорта
  getItems(importId, page = 1, pageSize = 50) {
    const query = new URLSearchParams({
      page: String(page),
      page_size: String(pageSize),
    });

    return request(`/imports/${importId}/items/?${query}`);
  },

  // Редактирование строки
  updateItem(itemId, data) {
    return request(`/items/${itemId}/`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(data),
    });
  },

  // Удаление строки
  deleteItem(itemId) {
    return request(`/items/${itemId}/`, {
      method: 'DELETE',
    });
  },

  // Удаление всего импорта
  deleteImport(importId) {
    return request(`/imports/${importId}/`, {
      method: 'DELETE',
    });
  },
};
