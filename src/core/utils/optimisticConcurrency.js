import ConflictError from "../errors/conflict.error.js";
import ValidationError from "../errors/validation.error.js";

export function expectedVersion(value, label = "record") {
    if (!value) {
        throw new ValidationError(
            `The ${label} version is required. Reload it and try again.`
        );
    }

    const version = value instanceof Date ? value : new Date(value);

    if (Number.isNaN(version.getTime())) {
        throw new ValidationError(`The ${label} version is invalid.`);
    }

    return version;
}

export async function guardedUpdate(
    delegate,
    id,
    versionValue,
    data,
    label = "record"
) {
    const updatedAt = expectedVersion(versionValue, label);
    const nextUpdatedAt = new Date(
        Math.max(Date.now(), updatedAt.getTime() + 1)
    );
    const result = await delegate.updateMany({
        where: { id: Number(id), updatedAt },
        data: {
            ...data,
            updatedAt: nextUpdatedAt
        }
    });

    if (result.count !== 1) {
        throw new ConflictError(
            `This ${label} was changed or removed by another user. Reload it before saving your changes.`
        );
    }

    return delegate.findFirst({
        where: { id: Number(id) }
    });
}
