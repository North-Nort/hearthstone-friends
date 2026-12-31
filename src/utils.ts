import { supabase } from './supabase'

export function cardImageUrl(path: string | null | undefined): string {
  if (!path || !supabase) return ''
  return supabase.storage.from('card-art').getPublicUrl(path).data.publicUrl
}
