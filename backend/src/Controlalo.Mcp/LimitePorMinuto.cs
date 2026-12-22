namespace Controlalo.Mcp;

/// <summary>Límite simple por instancia y por ventanas de un minuto (10.5).</summary>
public class LimitePorMinuto(TimeProvider reloj)
{
    public const int Maximo = 60;

    private readonly Lock _candado = new();
    private long _minuto;
    private int _usadas;

    public bool Permitir()
    {
        lock (_candado)
        {
            var minuto = reloj.GetUtcNow().ToUnixTimeSeconds() / 60;
            if (minuto != _minuto) (_minuto, _usadas) = (minuto, 0);
            return ++_usadas <= Maximo;
        }
    }
}
