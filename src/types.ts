export type CardEffect = {
  trigger: 'on_play' | 'on_damage' | 'deathrattle'
  mode?: 'battlecry' | 'aura'
  buff_stat?: 'attack' | 'health' | 'both'
  buff_keywords?: CardKeyword[]
  draw_target?: 'self' | 'opponent' | 'both'
  draw_count?: number
  draw_per_count?: number
  per_count?: number
  count_condition?: 'hand' | 'friendly_minions' | 'deck' | 'all_minions'
  action: 'deal_damage' | 'discover_card' | 'draw_card' | 'gain_armor' | 'return_friendly_minion' | 'buff' | 'transform_minion'
  draw_type?: 'any' | 'minion' | 'spell'
  target: 'self' | 'selected_enemy' | 'enemy_hero' | 'random_enemy' | 'selected_minion' | 'all_enemies' | 'all_minions' | 'all_enemy_minions' | 'friendly_hero' | 'class_minions'
  amount: number
}

export type CardKeyword = 'divine_shield' | 'taunt' | 'charge'

export type Card = {
  id: string
  name: string
  image_path: string | null
  mana: number
  mana_discount_per_count?: number
  mana_discount_condition?: 'hand' | 'friendly_minions' | 'deck' | 'all_minions'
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
