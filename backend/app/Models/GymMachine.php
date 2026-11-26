<?php

namespace App\Models;

use App\Enums\Equipment;
use App\Models\Concerns\BelongsToUser;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Una máquina concreta del gimnasio (p. ej. la polea Roja): el mismo peso marcado no rinde igual en todas. */
class GymMachine extends Model
{
    use BelongsToUser, HasFactory;

    protected $fillable = ['user_id', 'name', 'equipment', 'archived_at'];

    protected function casts(): array
    {
        return [
            'equipment' => Equipment::class,
            'archived_at' => 'datetime',
        ];
    }

    public function scopeActive(Builder $query): void
    {
        $query->whereNull('archived_at');
    }

    public function workoutExercises(): HasMany
    {
        return $this->hasMany(WorkoutExercise::class);
    }

    /** ¿Otra máquina activa del usuario ya usa este nombre (sin distinguir mayúsculas)? */
    public static function nameTaken(string $name, ?int $exceptId = null): bool
    {
        return static::query()
            ->active()
            ->whereRaw('lower(name) = ?', [mb_strtolower(trim($name))])
            ->when($exceptId, fn (Builder $query) => $query->whereKeyNot($exceptId))
            ->exists();
    }
}
