export type CardEffect = {
  trigger: 'on_play' | 'on_damage'
  action: 'deal_damage' | 'discover_card'
  target: 'enemy_hero' | 'all_enemies' | 'class_minions'
  amount: number
}

export type CardKeyword = 'divine_shield' | 'taunt' | 'charge'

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
  effects?: CardEffect[] | null
  keywords?: CardKeyword[] | null
  created_by: string | null
  created_at: string
  updated_at: string
  /** Runtime-only values for buffs while the card is in hand. */
  current_attack?: number
  current_health?: number
}
