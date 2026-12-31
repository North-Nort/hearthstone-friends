export type Card = {
  id: string
  name: string
  image_path: string | null
  mana: number
  attack: number
  health: number
  card_type: string
  tribe_school: string | null
  card_class: string | null
  rarity: string | null
  card_text: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}
