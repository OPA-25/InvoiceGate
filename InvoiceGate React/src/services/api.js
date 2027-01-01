import axios from 'axios';

const baseURL = import.meta.env.VITE_API_BASE_URL || '/api';
const ACTOR_NAME_KEY = 'invoicegate.actorName';
const DEFAULT_ACTOR_NAME = 'Accounts Clerk';

export const apiClient = axios.create({
  baseURL,
  timeout: 60000,
});

export function getCurrentActorName() {
  if (typeof localStorage === 'undefined') return DEFAULT_ACTOR_NAME;
  return localStorage.getItem(ACTOR_NAME_KEY)?.trim() || DEFAULT_ACTOR_NAME;
}

export function setCurrentActorName(name) {
  const actor = String(name || '').trim().slice(0, 120);
  if (actor && typeof localStorage !== 'undefined') {
    localStorage.setItem(ACTOR_NAME_KEY, actor);
  } else if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(ACTOR_NAME_KEY);
  }
  return actor || DEFAULT_ACTOR_NAME;
}

export function extractErrorMessage(err, fallback = 'Something went wrong. Please try again.') {
  if (!err) return fallback;
  if (err.response?.data?.message) return err.response.data.message;
  if (err.code === 'ERR_NETWORK' || err.message?.includes('Network Error')) {
    return import.meta.env.VITE_API_BASE_URL
      ? `Cannot reach the InvoiceGate backend API (${import.meta.env.VITE_API_BASE_URL}). If hosted on Render Free Tier, wait 30–50 seconds for it to wake up and try again.`
      : 'Cannot reach the InvoiceGate backend API. Make sure Spring Boot is running on port 9090.';
  }
  return err.message || fallback;
}

export const dashboardApi = {
  getSummary: () => apiClient.get('/dashboard/summary', { params: { actor: getCurrentActorName() } }).then((r) => r.data),
  getRecentInvoices: () => apiClient.get('/dashboard/recent-invoices').then((r) => r.data),
  getActivity: () => apiClient.get('/dashboard/activity').then((r) => r.data),
};

export const invoiceApi = {
  upload: (file, uploadedBy = getCurrentActorName(), autoExtract = true, onProgress) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('uploadedBy', uploadedBy);
    formData.append('autoExtract', String(autoExtract));
    return apiClient
      .post('/invoices/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (e) => {
          if (onProgress && e.total) {
            onProgress(Math.round((e.loaded * 100) / e.total));
          }
        },
      })
      .then((r) => r.data);
  },
  list: (params) =>
    apiClient.get('/invoices', { params: { ...params, actor: getCurrentActorName() } }).then((r) => r.data),
  getById: (id, actor = getCurrentActorName()) =>
    apiClient.get(`/invoices/${id}`, { params: { actor } }).then((r) => r.data),
  getAuditLog: (id, actor = getCurrentActorName()) =>
    apiClient.get(`/invoices/${id}/audit`, { params: { actor } }).then((r) => r.data),
  update: (id, payload) => apiClient.put(`/invoices/${id}`, payload).then((r) => r.data),
  remove: (id, actor = getCurrentActorName()) =>
    apiClient.delete(`/invoices/${id}`, { params: { actor } }),
  extract: (id, actor = getCurrentActorName()) =>
    apiClient.post(`/invoices/${id}/extract`, null, { params: { actor } }).then((r) => r.data),
  verify: (id, actor = getCurrentActorName()) =>
    apiClient.post(`/invoices/${id}/verify`, null, { params: { actor } }).then((r) => r.data),
  requestReview: (id, payload) =>
    apiClient.post(`/invoices/${id}/review`, payload).then((r) => r.data),
  approve: (id, payload) => apiClient.post(`/invoices/${id}/approve`, payload).then((r) => r.data),
  reject: (id, payload) => apiClient.post(`/invoices/${id}/reject`, payload).then((r) => r.data),
  fileUrl: (id, download = false) => {
    const params = new URLSearchParams({ actor: getCurrentActorName() });
    if (download) params.set('download', 'true');
    return `${baseURL}/invoices/${id}/file?${params.toString()}`;
  },
};

export const reviewApi = {
  getQueue: (params) =>
    apiClient.get('/reviews', { params: { ...params, actor: getCurrentActorName() } }).then((r) => r.data),
};

export const duplicateApi = {
  list: (status) =>
    apiClient.get('/duplicates', { params: { ...(status ? { status } : {}), actor: getCurrentActorName() } }).then((r) => r.data),
  resolve: (id, payload) =>
    apiClient.post(`/duplicates/${id}/resolve`, payload).then((r) => r.data),
};

export const systemApi = {
  getStatus: () => apiClient.get('/system/status').then((r) => r.data),
};
