export const EFFECT_TRIGGERS = [
  { id: 'battlecry', label: 'Боевой клич' },
  { id: 'deathrattle', label: 'Предсмертный хрип' },
  { id: 'resonance', label: 'Резонанс' },
  { id: 'damaged', label: 'Когда существо получает урон' },
  { id: 'deals_damage', label: 'Когда это существо наносит урон' },
  { id: 'after_attack', label: 'После атаки этим существом или оружием' },
  { id: 'owner_draws_card', label: 'Когда вы берёте карту' },
  { id: 'start_turn', label: 'В начале хода' },
  { id: 'end_turn', label: 'В конце хода' },
  { id: 'activation', label: 'При активации локации' },
  { id: 'aura', label: 'Аура — пока это существо на поле' },
  { id: 'owner_plays_spell', label: 'Когда вы разыгрываете заклинание' },
  { id: 'hand_cost', label: 'Постоянный эффект стоимости карты в руке' },
  { id: 'owner_plays_minion', label: 'Когда вы разыгрываете существо' },
];

export const EFFECT_TYPES = [
  { id: 'damage', label: 'Наносит урон' },
  { id: 'heal', label: 'Восстанавливает здоровье' },
  { id: 'draw', label: 'Взятие карты' },
  { id: 'armor', label: 'Получение брони' },
  { id: 'bounce', label: 'Возвращение выбранного существа в руку' },
  { id: 'destroy', label: 'Уничтожение существа по условиям' },
  { id: 'destroy_after_history', label: 'Уничтожить существ, призванных после существа из слота памяти' },
  { id: 'freeze', label: 'Заморозка существ' },
  { id: 'buff', label: 'Усиление существа' },
  { id: 'summon_god', label: 'Призывание бога' },
  { id: 'add_to_hand', label: 'Положить карту в руку' },
  { id: 'shuffle_into_deck', label: 'Замешать карту в колоду' },
  { id: 'steal_from_hand', label: 'Заставить противника отдать карту' },
  { id: 'silence', label: 'Немота — убрать текст и усиления существа' },
  { id: 'summon_minion', label: 'Призыв существа' },
  { id: 'cost_reduction', label: 'Снижение стоимости карт' },
  { id: 'temporary_cost_aura', label: 'Временная аура снижения стоимости' },
  { id: 'counter_card', label: 'Отмена карты противника' },
  { id: 'choose_effect', label: 'Выбор одного эффекта' },
  { id: 'upgrade_hero_power', label: 'Улучшить силу героя' },
];

export const DAMAGE_TARGETS = [
  { id: 'hero', label: 'Герой противника' },
  { id: 'selected_enemy_character', label: 'Выбрать персонажа противника' },
  { id: 'selected_friendly_character', label: 'Выбрать своего персонажа' },
  { id: 'selected_character', label: 'Выбрать любого персонажа' },
  { id: 'selected_minion', label: 'Выбрать любое существо' },
  { id: 'selected_enemy_minion', label: 'Выбрать существо противника' },
  { id: 'selected_friendly_minion', label: 'Выбрать своё существо' },
  { id: 'minion', label: 'Случайное существо (любая сторона)' },
  { id: 'all_characters', label: 'Все персонажи' },
  { id: 'all_minions', label: 'Все существа' },
  { id: 'enemy_minions', label: 'Все существа противника' },
  { id: 'enemy_characters', label: 'Все персонажи противника' },
  { id: 'random_enemy_minion', label: 'Случайное существо противника' },
  { id: 'random_enemy_character', label: 'Случайный противник (герой или существо)' },
  { id: 'remembered_minion', label: 'Запомненное существо' },
  { id: 'remembered_minion_neighbors', label: 'Соседние существа запомненного существа' },
  { id: 'random_enemy_distribute', label: 'Случайно распределить урон между противниками' },
  { id: 'random_enemy_minion_distribute', label: 'Случайно распределить урон между существами противника' },
];

export const DAMAGE_SCALING = [
  { id: 'fixed', label: 'Фиксированный урон' },
  { id: 'per_hand_card', label: 'За каждую карту в руке владельца' },
  { id: 'remembered_damage', label: 'Количество повторений из слота памяти' },
  { id: 'source_minion_attack', label: 'Атака этого существа' },
  { id: 'weapon_attack', label: 'Атака вашего оружия' },
  { id: 'hero_attack', label: 'Атака вашего героя (с оружием)' },
];

export function normalizeCardEffects(cardOrValue) {
  let value = cardOrValue?.effect ?? cardOrValue;
  try {
    if (typeof value === 'string') value = JSON.parse(value);
  } catch {
    return [];
  }
  if (value && !Array.isArray(value) && typeof value === 'object' && (Array.isArray(value.normal) || Array.isArray(value.forged))) {
    value = cardOrValue?.forged ? (value.forged || value.normal || []) : (value.normal || []);
  }
  if (Array.isArray(value)) return value.filter(group => group && typeof group === 'object');
  // Compatibility with cards saved by the first, single-effect editor.
  if (value && typeof value === 'object' && value.trigger) {
    return [{
      trigger: value.trigger,
      effects: [{
        type: value.type || 'damage',
        scaling: value.scaling || 'fixed',
        amount: Number(value.amount) || 0,
        target: value.target || 'enemy_characters',
      }],
    }];
  }
  return [];
}
