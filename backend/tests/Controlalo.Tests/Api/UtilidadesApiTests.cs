using Controlalo.Api.Funciones;

namespace Controlalo.Tests.Api;

public class UtilidadesApiTests
{
    [Theory]
    [InlineData("TIENDA", "TIENDA")]
    [InlineData("=1+1", "'=1+1")]
    [InlineData("@cmd", "'@cmd")]
    [InlineData("a,b", "\"a,b\"")]
    [InlineData(null, "")]
    public void Celda_del_CSV(string? valor, string esperado) => Assert.Equal(esperado, FuncionesConsultas.Celda(valor));
}
